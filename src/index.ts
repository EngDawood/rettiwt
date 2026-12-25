// rettiwt: Rettiwt-API (Rishikant181/Rettiwt-API, MIT) as a Cloudflare Worker.
// Secrets: RETTIWT_API_KEY (base64 X cookies; without it guest mode only)
//          WORKER_TOKEN   (bearer token required on every route except /)
import { Rettiwt } from "rettiwt-api";

interface Env {
  RETTIWT_API_KEY?: string; // default account
  WORKER_TOKEN?: string;
  [key: string]: string | undefined; // RETTIWT_API_KEY_<NAME> per extra account
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

const ROUTES = [
  "GET  /me   (select account: X-Account: <name> header or ?account=<name>)",
  "GET  /user/:idOrUsername",
  "GET  /user/:id/about | affiliates | followers | following | highlights | media | replies | subscriptions | timeline",
  "GET  /users/search?q=&count=&cursor=",
  "GET  /users/suggestions",
  "GET  /home/recommended?count=&cursor=",
  "GET  /home/followed?count=&cursor=",
  "GET  /bookmarks?count=&cursor=  /bookmark-folders  /bookmark-folders/:id/tweets",
  "GET  /likes?count=&cursor=  /lists?count=&cursor=",
  "POST /follow/:userId  /unfollow/:userId  /remove-follower/:userId",
  "POST /profile {..}  /profile/image {base64}  /profile/banner {base64}",
  "GET  /tweet/:id  /tweet/:id/replies?cursor=  /tweet/:id/history",
  "GET  /tweet/:id/likers?count=&cursor=  /tweet/:id/retweeters?count=&cursor=",
  "GET  /search?q=&count=&cursor=",
  "POST /post {text, replyTo?, quote?, media?}  /schedule {text, scheduleDate, ..}",
  "POST /upload {base64}  -> media id",
  "POST /like/:id /unlike/:id /retweet/:id /unretweet/:id",
  "POST /bookmark/:id /unbookmark/:id /delete/:id /unschedule/:id",
  "GET  /dm/inbox?cursor=  /dm/conversation/:id?cursor=",
  "DELETE /dm/conversation/:id",
  "GET  /list/:id  /list/:id/members?count=&cursor=  /list/:id/tweets?count=&cursor=",
  "POST /list {name, description?, private?}  /list/:id/members/:userId",
  "DELETE /list/:id  /list/:id/members/:userId",
  "POST /list/:id/mute  /list/:id/unmute",
];

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/$/, "") || "/";
    const q = url.searchParams;
    const count = Math.min(Number(q.get("count") ?? 20) || 20, 100);
    const cursor = q.get("cursor") ?? undefined;

    if (path === "/") {
      const accounts = Object.keys(env).filter((k) => k.startsWith("RETTIWT_API_KEY")).map((k) => k.replace("RETTIWT_API_KEY_?", "").toLowerCase() || "default");
      return json({ ok: true, service: "rettiwt", accounts, routes: ROUTES });
    }
    if (!env.WORKER_TOKEN || req.headers.get("authorization") !== `Bearer ${env.WORKER_TOKEN}`) {
      return json({ error: "unauthorized" }, 401);
    }

    const account = (req.headers.get("x-account") ?? q.get("account") ?? "default").toLowerCase();
    const apiKey = account === "default" ? env.RETTIWT_API_KEY : env[`RETTIWT_API_KEY_${account.toUpperCase()}`];
    if (account !== "default" && !apiKey) return json({ error: `unknown account: ${account}` }, 400);
    const r = new Rettiwt(apiKey ? { apiKey } : undefined);
    const body = async () => (await req.json().catch(() => ({}))) as Record<string, any>;
    const list = (d: { list: unknown[]; next?: string }) => json({ list: d.list.slice(0, count), next: d.next });
    const ok = (v: unknown) => json(typeof v === "boolean" ? { ok: v } : { ok: true, result: v });

    try {
      let m: RegExpMatchArray | null;

      // ---- users ----
      if (req.method === "GET" && path === "/me") return json(await r.user.details());
      if (req.method === "GET" && (m = path.match(/^\/user\/([\w]+)$/))) return json(await r.user.details(m[1]));
      if (req.method === "GET" && (m = path.match(/^\/user\/([\w]+)\/(about|affiliates|followers|following|highlights|media|replies|subscriptions|timeline)$/))) {
        const [, id, kind] = m;
        if (kind === "about") return json(await r.user.about(id));
        return list(await (r.user as any)[kind](id, count, cursor));
      }
      if (req.method === "GET" && path === "/users/search") {
        const term = q.get("q");
        if (!term) return json({ error: "q required" }, 400);
        return list(await r.user.search(term, count, cursor));
      }
      if (req.method === "GET" && path === "/users/suggestions") return list(await r.user.suggestions());
      if (req.method === "GET" && path === "/home/recommended") return list(await r.user.recommended(cursor));
      if (req.method === "GET" && path === "/home/followed") return list(await r.user.followed(cursor));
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
      if (req.method === "GET" && (m = path.match(/^\/tweet\/(\d+)$/))) return json(await r.tweet.details(m[1]));
      if (req.method === "GET" && (m = path.match(/^\/tweet\/(\d+)\/replies$/))) return list(await r.tweet.replies(m[1], cursor));
      if (req.method === "GET" && (m = path.match(/^\/tweet\/(\d+)\/history$/))) return json(await r.tweet.history(m[1]));
      if (req.method === "GET" && (m = path.match(/^\/tweet\/(\d+)\/(likers|retweeters)$/)))
        return list(await (r.tweet as any)[m[2]](m[1], count, cursor));
      if (req.method === "GET" && path === "/search") {
        const term = q.get("q");
        if (!term) return json({ error: "q required" }, 400);
        return list(await r.tweet.search({ includeWords: term.split(/\s+/) }, count, cursor));
      }
      if (req.method === "POST" && path === "/post") {
        const b = await body();
        if (!b.text) return json({ error: "text required" }, 400);
        return json({ id: await r.tweet.post(b as any) });
      }
      if (req.method === "POST" && path === "/schedule") {
        const b = await body();
        if (!b.text || !b.scheduleDate) return json({ error: "text and scheduleDate required" }, 400);
        return json({ id: await r.tweet.schedule(b as any) });
      }
      if (req.method === "POST" && path === "/upload") {
        const b = await body();
        if (!b.base64) return json({ error: "base64 required" }, 400);
        return json({ mediaId: await r.tweet.upload(b.base64) });
      }
      if (req.method === "POST" && (m = path.match(/^\/(like|unlike|retweet|unretweet|bookmark|unbookmark|delete|unschedule)\/(\d+)$/))) {
        const fn = { delete: "unpost" }[m[1]] ?? m[1];
        return ok(await (r.tweet as any)[fn](m[2]));
      }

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
      if (req.method === "POST" && path === "/list") return json({ id: await r.list.create((await body()) as any) });
      if (req.method === "DELETE" && (m = path.match(/^\/list\/(\d+)$/))) return ok(await r.list.delete(m[1]));
      if (req.method === "POST" && (m = path.match(/^\/list\/(\d+)\/members\/(\d+)$/)))
        return ok(await r.list.addMember(m[1], m[2]));
      if (req.method === "DELETE" && (m = path.match(/^\/list\/(\d+)\/members\/(\d+)$/)))
        return ok(await r.list.removeMember(m[1], m[2]));
      if (req.method === "POST" && (m = path.match(/^\/list\/(\d+)\/(mute|unmute)$/)))
        return ok(await (r.list as any)[m[2]](m[1]));

      return json({ error: "not found", routes: ROUTES }, 404);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 502);
    }
  },
};
