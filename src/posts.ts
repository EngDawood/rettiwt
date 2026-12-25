// Input handling shared by the REST routes and the MCP tools.
import type { AxiosInstance } from "axios";
import type { INewTweet, Rettiwt } from "rettiwt-api";
import { AccountError } from "./accounts.js";

const list = (value: unknown) => {
  const items = String(value ?? "").split(",").map((v) => v.trim().replace(/^[@#]/, "")).filter(Boolean);
  return items.length ? items : undefined;
};

const number = (value: unknown) => Number(value) || undefined;
const flag = (value: unknown) => ["1", "true"].includes(String(value)) || undefined;

function date(value: unknown, name: string): Date | undefined {
  if (value === undefined || value === "") return undefined;
  const d = new Date(value as string);
  if (isNaN(d.getTime())) throw new AccountError(`${name} is not a valid date`);
  return d;
}

/** rettiwt search filter from flat parameters; needs words or at least one filter. */
export function searchFilter(p: Record<string, unknown>): Parameters<Rettiwt["tweet"]["search"]>[0] {
  const filter = {
    includeWords: String(p.q ?? "").trim().split(/\s+/).filter(Boolean),
    fromUsers: list(p.from),
    toUsers: list(p.to),
    mentions: list(p.mentions),
    hashtags: list(p.hashtags),
    startDate: date(p.since, "since"),
    endDate: date(p.until, "until"),
    language: p.lang ? String(p.lang) : undefined,
    minLikes: number(p.min_likes),
    minRetweets: number(p.min_retweets),
    minReplies: number(p.min_replies),
    top: flag(p.top),
    onlyLinks: flag(p.links),
    onlyOriginal: flag(p.original),
  };
  const { includeWords, fromUsers, toUsers, mentions, hashtags } = filter;
  if (!includeWords.length && !fromUsers && !toUsers && !mentions && !hashtags) {
    throw new AccountError("q, from, to, mentions or hashtags required");
  }
  return filter;
}

/** The library's own limit for sending a post as a long one (X Premium). */
const LONG_POST = 280;

/**
 * Runs a publishing call and returns the new post's id. X can answer 200 and
 * still refuse; rettiwt then returns no id or says "Unknown error", so keep
 * what X said and raise it.
 */
async function publish(r: Rettiwt, call: () => Promise<string | undefined>, hint = ""): Promise<string> {
  let errors: { code?: number; message?: string }[] = [];
  axiosOf(r).interceptors.response.use((response) => {
    errors = response.data?.errors ?? [];
    return response;
  });
  let id: string | undefined;
  try {
    id = await call();
  } catch (e) {
    if (!errors.length) throw e;
  }
  if (id) return id;
  const reason = errors.map((e) => e.message).filter(Boolean).join("; ") || "no reason given";
  // details: lets withAccount recognise a rejected session
  throw Object.assign(new Error(`X did not accept the post: ${reason}${hint}`), { details: errors });
}

/** The HTTP client of one Rettiwt instance; instances live for a single call. */
const axiosOf = (r: Rettiwt) => (r.tweet as unknown as { config: { instance: AxiosInstance } }).config.instance;

/** Publishes a post, reply or quote. */
export async function createPost(r: Rettiwt, tweet: INewTweet): Promise<string> {
  const long = (tweet.text?.length ?? 0) > LONG_POST;
  if (long) {
    // rettiwt leaves the reply and quote out of long posts, which would then be
    // published on their own. X takes them in the same fields as for short posts.
    axiosOf(r).interceptors.request.use((config) => {
      if (config.url?.endsWith("/CreateNoteTweet")) {
        Object.assign(config.data.variables, {
          reply: tweet.replyTo ? { in_reply_to_tweet_id: tweet.replyTo, exclude_reply_user_ids: [] } : undefined,
          attachment_url: tweet.quote ? `https://x.com/i/status/${tweet.quote}` : undefined,
        });
      }
      return config;
    });
  }
  return publish(r, () => r.tweet.post(tweet), long ? ` (posts over ${LONG_POST} characters need X Premium)` : "");
}

/** Room for the quoted post's link: X counts any link as 23 characters, plus the line break. */
const SCHEDULED_QUOTE_MAX = LONG_POST - 24;

/** Schedules a post, refusing what X would drop or treat as "now". */
export async function schedulePost(r: Rettiwt, b: Record<string, any>): Promise<string> {
  const { scheduleDate, quote, replyTo, ...tweet } = b; // scheduleDate: old name of scheduleFor
  const when = b.scheduleFor ?? scheduleDate;
  if (!b.text || !when) throw new AccountError("text and scheduleFor required");
  const scheduleFor = new Date(when);
  // Written so that an invalid date (NaN) is refused too.
  if (!(scheduleFor.getTime() > Date.now())) {
    throw new AccountError("scheduleFor must be a valid date in the future");
  }
  if (replyTo) throw new AccountError("replies cannot be scheduled; post the reply now instead");
  if (quote) {
    // Scheduled posts have no quote field. X shows a post's link at the end of the text as a quote.
    if (String(b.text).length > SCHEDULED_QUOTE_MAX) {
      throw new AccountError(`a scheduled quote can have at most ${SCHEDULED_QUOTE_MAX} characters`);
    }
    const quoted = await r.tweet.details(String(quote));
    if (!quoted) throw new AccountError(`post to quote not found: ${quote}`, 404);
    tweet.text = `${b.text}\n${quoted.url}`;
  }
  return publish(r, () => r.tweet.schedule({ ...tweet, scheduleFor } as INewTweet));
}
