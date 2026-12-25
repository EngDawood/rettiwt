// Input handling shared by the REST routes and the MCP tools.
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

/** Schedules a post, refusing dates X would treat as "now". */
export async function schedulePost(r: Rettiwt, b: Record<string, any>): Promise<string | undefined> {
  const { scheduleDate, ...tweet } = b; // scheduleDate: old name of scheduleFor
  const when = b.scheduleFor ?? scheduleDate;
  if (!b.text || !when) throw new AccountError("text and scheduleFor required");
  const scheduleFor = new Date(when);
  // Written so that an invalid date (NaN) is refused too.
  if (!(scheduleFor.getTime() > Date.now())) {
    throw new AccountError("scheduleFor must be a valid date in the future");
  }
  return r.tweet.schedule({ ...tweet, scheduleFor } as INewTweet);
}
