// The X routes of the REST API.
import type { INewTweet, Rettiwt } from "rettiwt-api";
import { type Principal, type Resolved, withAccount } from "../accounts/accounts.js";
import type { Env } from "../shared/env.js";
import { AccountError } from "../shared/errors.js";
import { json } from "../shared/http.js";
import { ownProfile, userId } from "./client.js";
import { homeFeed } from "./feed.js";
import { readPost } from "./fxembed.js";
import { createPost, schedulePost, searchFilter } from "./posts.js";

/** Shown at GET /api. */
export const ROUTES = [
  "GET  /accounts   (the accounts your token can use)",
  "GET  /me   (select account: X-Account: <name> header or ?account=<name>)",
  "GET  /user/:idOrUsername",
  "GET  /user/:username/about",
  "GET  /user/:idOrUsername/affiliates | followers | following | highlights | media | replies | subscriptions | timeline",
  "GET  /users/search?q=&count=&cursor=",
  "GET  /users/suggestions",
  "GET  /home/recommended?count=&cursor=",
  "GET  /home/followed?count=&cursor=",
  "GET  /bookmarks?count=&cursor=  /bookmark-folders  /bookmark-folders/:id/tweets",
  "GET  /likes?count=&cursor=  /lists?count=&cursor=",
  "POST /follow/:userId  /unfollow/:userId  /remove-follower/:userId",
  "POST /profile {..}  /profile/image {base64}  /profile/banner {base64}",
  "GET  /tweet/:id?translate=ar   (translate: any language code)",
  "GET  /tweet/:id/replies?cursor=  /tweet/:id/history",
  "GET  /tweet/:id/likers?count=&cursor=  /tweet/:id/retweeters?count=&cursor=",
  "GET  /search?q=&count=&cursor=   filters: from, to, mentions, hashtags (comma lists), since, until, lang, min_likes, min_retweets, min_replies, top=1, links=1, original=1",
  "POST /post {text, replyTo?, quote?, media?: [{id}]}  /schedule {text, scheduleFor (ISO date), quote?, media?}",
  "POST /upload {base64}  -> media id",
  "POST /media/:id/metadata {altText?, sensitiveWarning?: [adult_content|graphic_violence|other], aiGenerated?}",
  "POST /like/:id /unlike/:id /retweet/:id /unretweet/:id",
  "POST /bookmark/:id /unbookmark/:id /delete/:id /unschedule/:id",
  "GET  /dm/inbox?cursor=  /dm/conversation/:id?cursor=",
  "DELETE /dm/conversation/:id",
  "GET  /list/:id  /list/:id/members?count=&cursor=  /list/:id/tweets?count=&cursor=",
  "POST /list {name, description?, isPrivate?}  /list/:id/members/:userId",
  "PATCH /list/:id {name?, description?, isPrivate?}",
  "DELETE /list/:id  /list/:id/members/:userId",
  "POST /list/:id/mute  /list/:id/unmute",
];

/** Usage label of a request: its path with ids and usernames taken out. */
function routeLabel(method: string, path: string): string {
  const parts = path.split("/").slice(1);
  return `${method} /${parts.map((p, i) => (/^\d/.test(p) || (i === 1 && ["user", "bookmark-folders"].includes(parts[0])) ? ":id" : p)).join("/")}`;
}

/** Bytes of a base64 string or data: URL. */
function decodeBase64(value: string): ArrayBuffer {
  try {
    const bin = atob(value.replace(/^data:[^,]*,/, ""));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
  } catch {
    throw new AccountError("base64 is not valid base64");
  }
}

/** The X routes; undefined when nothing matches. */
async function dispatch(
  req: Request,
  url: URL,
  path: string,
  env: Env,
  r: Rettiwt,
  account: Resolved
): Promise<Response | undefined> {
  const q = url.searchParams;
  const count = Math.min(Number(q.get("count") ?? 20) || 20, 100);
  const cursor = q.get("cursor") ?? undefined;
  const body = async () => ((await req.json().catch(() => null)) ?? {}) as Record<string, any>;
  // Never trim: "next" continues after everything X sent, so trimmed items would be lost.
  const list = (d: { list: unknown[]; next?: string }) => json({ list: d.list, next: d.next });
  const ok = (v: unknown) => json(typeof v === "boolean" ? { ok: v } : { ok: true, result: v });
  let m: RegExpMatchArray | null;

  // ---- users ----
  if (req.method === "GET" && path === "/me") return json(await ownProfile(r, account.username));
  if (req.method === "GET" && (m = path.match(/^\/user\/([\w]+)$/))) return json(await r.user.details(m[1]));
  if (req.method === "GET" && (m = path.match(/^\/user\/([\w]+)\/(about|affiliates|followers|following|highlights|media|replies|subscriptions|timeline)$/))) {
    const [, id, kind] = m;
    if (kind === "about") return json(await r.user.about(id));
    return list(await (r.user as any)[kind](await userId(r, id), count, cursor));
  }
  if (req.method === "GET" && path === "/users/search") {
    const term = q.get("q");
    if (!term) throw new AccountError("q required");
    return list(await r.user.search(term, count, cursor));
  }
  if (req.method === "GET" && path === "/users/suggestions") return list(await r.user.suggestions());
  if (req.method === "GET" && path === "/home/recommended") return list(await homeFeed(env, account, r, "recommended", count, cursor));
  if (req.method === "GET" && path === "/home/followed") return list(await homeFeed(env, account, r, "followed", count, cursor));
  if (req.method === "GET" && path === "/bookmarks") return list(await r.user.bookmarks(count, cursor));
  if (req.method === "GET" && path === "/bookmark-folders") return list(await r.user.bookmarkFolders(cursor));
  if (req.method === "GET" && (m = path.match(/^\/bookmark-folders\/([\w-]+)\/tweets$/)))
    return list(await r.user.bookmarkFolderTweets(m[1], count, cursor));
  if (req.method === "GET" && path === "/likes") return list(await r.user.likes(count, cursor));
  if (req.method === "GET" && path === "/lists") return list(await r.user.lists(count, cursor));
  if (req.method === "POST" && (m = path.match(/^\/(follow|unfollow|remove-follower)\/(\d+)$/))) {
    const fn = { follow: "follow", unfollow: "unfollow", "remove-follower": "removeFollower" }[m[1]]!;
    return ok(await (r.user as any)[fn](m[2]));
  }
  if (req.method === "POST" && path === "/profile") return ok(await r.user.updateProfile(await body()));
  if (req.method === "POST" && path === "/profile/image") return ok(await r.user.updateProfileImage((await body()).base64));
  if (req.method === "POST" && path === "/profile/banner") return ok(await r.user.updateProfileBanner((await body()).base64));

  // ---- tweets ----
  if (req.method === "GET" && (m = path.match(/^\/tweet\/(\d+)\/replies$/))) return list(await r.tweet.replies(m[1], cursor));
  if (req.method === "GET" && (m = path.match(/^\/tweet\/(\d+)\/history$/))) return json(await r.tweet.history(m[1]));
  if (req.method === "GET" && (m = path.match(/^\/tweet\/(\d+)\/(likers|retweeters)$/)))
    return list(await (r.tweet as any)[m[2]](m[1], count, cursor));
  if (req.method === "GET" && path === "/search") {
    return list(await r.tweet.search(searchFilter(Object.fromEntries(q)), count, cursor));
  }
  if (req.method === "POST" && path === "/post") {
    const b = await body();
    if (!b.text) throw new AccountError("text required");
    return json({ id: await createPost(r, b as INewTweet) });
  }
  if (req.method === "POST" && path === "/schedule") return json({ id: await schedulePost(r, await body()) });
  if (req.method === "POST" && path === "/upload") {
    const b = await body();
    if (!b.base64) throw new AccountError("base64 required");
    return json({ mediaId: await r.tweet.upload(decodeBase64(b.base64)) });
  }
  if (req.method === "POST" && (m = path.match(/^\/(like|unlike|retweet|unretweet|bookmark|unbookmark|delete|unschedule)\/(\d+)$/))) {
    const fn = { delete: "unpost" }[m[1]] ?? m[1];
    return ok(await (r.tweet as any)[fn](m[2]));
  }

  if (req.method === "POST" && (m = path.match(/^\/media\/(\d+)\/metadata$/)))
    return ok(await r.tweet.setMediaMetadata(m[1], (await body()) as any));

  // ---- direct messages ----
  if (req.method === "GET" && path === "/dm/inbox") return json(await r.dm.inbox(cursor));
  if (req.method === "GET" && (m = path.match(/^\/dm\/conversation\/([\w-]+)$/)))
    return json(await r.dm.conversation(m[1], cursor));
  if (req.method === "DELETE" && (m = path.match(/^\/dm\/conversation\/([\w-]+)$/))) {
    await r.dm.deleteConversation(m[1]);
    return ok(true);
  }

  // ---- lists ----
  if (req.method === "GET" && (m = path.match(/^\/list\/(\d+)$/))) return json(await r.list.details(m[1]));
  if (req.method === "GET" && (m = path.match(/^\/list\/(\d+)\/(members|tweets)$/)))
    return list(await (r.list as any)[m[2]](m[1], count, cursor));
  if (req.method === "POST" && path === "/list") {
    const b = await body();
    if (!b.name) throw new AccountError("name required");
    const isPrivate = Boolean(b.isPrivate ?? b.private); // private: old name of isPrivate
    return json({ id: await r.list.create({ name: b.name, description: b.description, isPrivate }) });
  }
  if (req.method === "PATCH" && (m = path.match(/^\/list\/(\d+)$/))) return json(await r.list.update(m[1], await body()));
  if (req.method === "DELETE" && (m = path.match(/^\/list\/(\d+)$/))) return ok(await r.list.delete(m[1]));
  if (req.method === "POST" && (m = path.match(/^\/list\/(\d+)\/members\/(\d+)$/)))
    return ok(await r.list.addMember(m[1], m[2]));
  if (req.method === "DELETE" && (m = path.match(/^\/list\/(\d+)\/members\/(\d+)$/)))
    return ok(await r.list.removeMember(m[1], m[2]));
  if (req.method === "POST" && (m = path.match(/^\/list\/(\d+)\/(mute|unmute)$/)))
    return ok(await (r.list as any)[m[2]](m[1]));
  return undefined;
}

/** Runs one X route as the account the caller chose. */
export async function handleX(
  req: Request,
  url: URL,
  path: string,
  env: Env,
  ctx: ExecutionContext,
  principal: Principal
): Promise<Response> {
  const account = req.headers.get("x-account") ?? url.searchParams.get("account");
  const label = routeLabel(req.method, path);
  const post = req.method === "GET" && path.match(/^\/tweet\/(\d+)$/);
  if (post) {
    return json(await readPost(env, post[1], url.searchParams.get("translate"), () =>
      withAccount(env, ctx, principal, account, label, (r) => r.tweet.details(post[1]))));
  }
  return withAccount(env, ctx, principal, account, label, async (r, resolved) => {
    const res = await dispatch(req, url, path, env, r, resolved);
    if (!res) throw new AccountError("not found; see GET /api for the routes", 404);
    return res;
  });
}
