// Reading posts through FxEmbed's public API (docs.fxembed.com): translation,
// and a backup for when X refuses the account. It is read-only and sees only
// post ids, never the account. Off when FXEMBED_API is not set.
import type { ITweet, IUser } from "rettiwt-api";
import type { Env } from "../shared/env.js";
import { AccountError, errorMessage } from "../shared/errors.js";

interface Translation {
  text: string;
  from: string;
  to: string;
}

/** A post as rettiwt returns it, plus what FxEmbed adds. */
type Post = Omit<Partial<ITweet>, "quoted"> & { translation?: Translation | null; quoted?: Post };

interface FxPost {
  type: "status" | "tombstone";
  id: string;
  url: string;
  text: string;
  raw_text?: { facets?: { type: string; original?: string; replacement?: string }[] };
  author: FxUser;
  created_timestamp: number;
  lang: string | null;
  likes?: number;
  reposts?: number;
  replies?: number;
  quotes?: number;
  bookmarks?: number;
  views?: number | null;
  replying_to?: { status?: string } | null;
  media?: { all?: { type: string; id: string; url: string; thumbnail_url?: string }[] };
  quote?: FxPost;
  translation?: { text: string; source_lang: string; target_lang: string } | null;
}

interface FxUser {
  id: string;
  screen_name: string;
  name: string;
  description?: string;
  location?: string;
  followers: number;
  following: number;
  likes: number;
  statuses: number;
  joined: string;
  avatar_url: string;
  banner_url?: string;
  verification?: { verified: boolean };
}

const user = (u: FxUser): IUser => ({
  createdAt: new Date(u.joined).toISOString(),
  description: u.description,
  followersCount: u.followers,
  followingsCount: u.following,
  fullName: u.name,
  id: u.id,
  isVerified: Boolean(u.verification?.verified),
  likeCount: u.likes,
  location: u.location,
  pinnedTweets: [], // not given by FxEmbed
  profileBanner: u.banner_url,
  profileImage: u.avatar_url,
  statusesCount: u.statuses,
  userName: u.screen_name,
});

function translation(p: FxPost): Translation | null {
  const t = p.translation;
  // For a language it does not know, FxEmbed returns the original text.
  return t && t.text !== p.text ? { text: t.text, from: t.source_lang, to: t.target_lang } : null;
}

function toPost(p: FxPost, translated: boolean): Post {
  const facets = p.raw_text?.facets ?? [];
  const media = (p.media?.all ?? []).filter((m) => ["photo", "video", "gif"].includes(m.type));
  const replyTo = p.replying_to?.status;
  return {
    bookmarkCount: p.bookmarks,
    // The first post of the conversation is only known when this is it.
    conversationId: replyTo ? undefined : p.id,
    createdAt: new Date(p.created_timestamp * 1000).toISOString(),
    entities: {
      hashtags: facets.flatMap((f) => (f.type === "hashtag" && f.original ? f.original.replace(/^#/, "") : [])),
      mentionedUsers: facets.flatMap((f) => (f.type === "mention" && f.original ? f.original.replace(/^@/, "") : [])),
      urls: facets.flatMap((f) => (f.type === "url" && f.replacement ? f.replacement : [])),
    },
    fullText: p.text,
    id: p.id,
    lang: p.lang ?? "und",
    likeCount: p.likes,
    media: media.length
      ? media.map((m) => ({
          id: m.id,
          thumbnailUrl: m.type === "video" ? m.thumbnail_url : undefined,
          type: m.type.toUpperCase() as NonNullable<ITweet["media"]>[number]["type"],
          url: m.type === "photo" ? m.url.split("?")[0] : m.url,
        }))
      : undefined,
    quoteCount: p.quotes,
    quoted: p.quote?.type === "status" ? toPost(p.quote, translated) : undefined,
    replyCount: p.replies,
    replyTo,
    retweetCount: p.reposts,
    tweetBy: user(p.author),
    url: p.url,
    viewCount: p.views ?? undefined,
    ...(translated ? { translation: translation(p) } : {}),
  };
}

async function fetchPost(env: Env, id: string, translate?: string): Promise<Post> {
  const url = new URL(`${env.FXEMBED_API!.replace(/\/+$/, "")}/2/status/${id}`);
  if (translate) url.searchParams.set("lang", translate);
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "rettiwt-worker" },
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => null)) as { status?: FxPost | null } | null;
  if (!res.ok || data?.status?.type !== "status") throw new Error(`FxEmbed could not read the post (${res.status})`);
  return toPost(data.status, Boolean(translate));
}

/**
 * One post, read as the account. When X refuses that, FxEmbed's copy is
 * returned instead, marked with `source`. `translate` (a language code) adds
 * `translation` to the post and the post it quotes; null means there was
 * nothing to translate.
 */
export async function readPost(
  env: Env,
  id: string,
  translate: string | null | undefined,
  asAccount: () => Promise<ITweet | undefined>
): Promise<Post & { translationError?: string; source?: "fxembed" }> {
  if (!/^\d{2,20}$/.test(id)) throw new AccountError("post id must be a number");
  if (translate && !/^[a-z]{2,3}(-[a-z]{2,4})?$/i.test(translate)) {
    throw new AccountError("translate must be a language code, e.g. ar or en");
  }
  if (translate && !env.FXEMBED_API) throw new AccountError("translation is off: FXEMBED_API is not set", 501);

  const translated = translate
    ? fetchPost(env, id, translate).then(
        (post) => ({ post, error: undefined }),
        (e) => ({ post: undefined, error: errorMessage(e) })
      )
    : undefined;

  let post: Post;
  try {
    const found = await asAccount();
    if (!found) throw new AccountError(`post not found: ${id}`, 404);
    post = JSON.parse(JSON.stringify(found));
  } catch (e) {
    // Below 429: refused by this worker, or X answered that there is no such post.
    if (!env.FXEMBED_API || (e instanceof AccountError && e.status < 429)) throw e;
    const backup = translated ? (await translated).post : await fetchPost(env, id).catch(() => undefined);
    if (!backup) throw e;
    return { ...backup, source: "fxembed" };
  }

  if (!translated) return post;
  const { post: copy, error } = await translated;
  if (!copy) return { ...post, translation: null, translationError: error };
  return {
    ...post,
    translation: copy.translation,
    ...(post.quoted ? { quoted: { ...post.quoted, translation: copy.quoted?.translation ?? null } } : {}),
  };
}
