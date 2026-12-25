// rettiwt: Rettiwt-API (Rishikant181/Rettiwt-API, MIT) as a Cloudflare Worker.
// REST routes + /dashboard (account/token management, KV) + /mcp (MCP server).
// Secrets: RETTIWT_API = bearer token controlling the worker (REST + MCP),
// WORKER_TOKEN = dashboard password,
// AUTH_TOKEN+CT0+TWID = X session of the main account. See README.
import {
  AccountError,
  Env,
  envAccountNames,
  fetchUsername,
  homeFeed,
  loadStoredAccounts,
  maskAccount,
  normalizeApiKey,
  patchStoredAccount,
  resolveAccount,
  StoredAccount,
  updateStoredAccounts,
} from "./accounts.js";
import { DASHBOARD_HTML } from "./dashboard.js";
import { handleMcp } from "./mcp.js";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Bytes of a base64 string or data: URL. */
function decodeBase64(value: string): ArrayBuffer {
  try {
    const bin = atob(value.replace(/^data:[^,]*,/, ""));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
  } catch {
    throw new AccountError("base64 is not valid base64");
  }
}

const ROUTES = [
  "GET  /me   (select account: X-Account: <name> header or ?account=<name>)",
  "GET  /user/:idOrUsername",
  "GET  /user/:username/about",
  "GET  /user/:id/affiliates | followers | following | highlights | media | replies | subscriptions | timeline",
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
  "POST /post {text, replyTo?, quote?, media?: [{id}]}  /schedule {text, scheduleFor (ISO date), ..}",
  "POST /upload {base64}  -> media id",
  "POST /like/:id /unlike/:id /retweet/:id /unretweet/:id",
  "POST /bookmark/:id /unbookmark/:id /delete/:id /unschedule/:id",
  "GET  /dm/inbox?cursor=  /dm/conversation/:id?cursor=",
  "DELETE /dm/conversation/:id",
  "GET  /list/:id  /list/:id/members?count=&cursor=  /list/:id/tweets?count=&cursor=",
  "POST /list {name, description?, isPrivate?}  /list/:id/members/:userId",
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

    if (path === "/" && req.method === "GET" && q.get("format") !== "json") {
      return Response.redirect(new URL("/dashboard", url).toString(), 302);
    }
    if (path === "/" || path === "/api") {
      return json({
        ok: true,
        service: "rettiwt",
        dashboard: "/dashboard",
        mcp: "/mcp",
        routes: ROUTES,
      });
    }
    if (path === "/dashboard" && req.method === "GET") {
      return new Response(DASHBOARD_HTML, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (path === "/mcp") return handleMcp(req, env);
    const adminToken = path.startsWith("/api/accounts") ? (env.WORKER_TOKEN || env.RETTIWT_API) : (env.RETTIWT_API || env.WORKER_TOKEN);
    if (!adminToken || req.headers.get("authorization") !== `Bearer ${adminToken}`) {
      return json({ error: "unauthorized" }, 401);
    }

    const body = async () => (await req.json().catch(() => ({}))) as Record<string, any>;

    // ---- dashboard account management (KV) ----
    if (path === "/api/accounts" || path.startsWith("/api/accounts/")) {
      if (!env.ACCOUNTS) {
        return json(
          { error: "KV binding ACCOUNTS is not configured; dashboard accounts unavailable (env accounts still work)" },
          501
        );
      }
      try {
        const accounts = await loadStoredAccounts(env);
        if (req.method === "GET" && path === "/api/accounts") {
          return json({ accounts: accounts.map(maskAccount), envAccounts: envAccountNames(env) });
        }
        if (req.method === "POST" && path === "/api/accounts") {
          const b = await body();
          const apiKey = normalizeApiKey(b);
          const fetched = await fetchUsername(apiKey);
          const now = new Date().toISOString();
          const account: StoredAccount = {
            id: crypto.randomUUID(),
            name: (b.name?.trim() || fetched.username || "unnamed") as string,
            username: fetched.username,
            apiKey,
            enabled: true,
            createdAt: now,
            updatedAt: now,
          };
          await updateStoredAccounts(env, (current) => [...current, account]);
          return json({ account: maskAccount(account), fetchError: fetched.error ?? null }, 201);
        }
        const idMatch = path.match(/^\/api\/accounts\/([\w-]+)(\/test)?$/);
        const target = idMatch ? accounts.find((a) => a.id === idMatch[1]) : undefined;
        if (!target) return json({ error: "account not found" }, 404);
        if (req.method === "POST" && idMatch![2]) {
          const fetched = await fetchUsername(target.apiKey);
          if (fetched.username) await patchStoredAccount(env, target.id, { username: fetched.username });
          return json({ username: fetched.username ?? null, error: fetched.error ?? null });
        }
        if (req.method === "PATCH") {
          const b = await body();
          const patch: Partial<StoredAccount> = {};
          let fetchError: string | null = null;
          if (typeof b.name === "string" && b.name.trim()) patch.name = b.name.trim();
          if (typeof b.enabled === "boolean") patch.enabled = b.enabled;
          if (b.auth_token || b.api_key) {
            patch.apiKey = normalizeApiKey(b);
            const fetched = await fetchUsername(patch.apiKey);
            if (fetched.username) patch.username = fetched.username;
            fetchError = fetched.error ?? null;
          }
          return json({ account: maskAccount(await patchStoredAccount(env, target.id, patch)), fetchError });
        }
        if (req.method === "DELETE") {
          await updateStoredAccounts(env, (current) => current.filter((a) => a.id !== target.id));
          return json({ ok: true });
        }
        return json({ error: "method not allowed" }, 405);
      } catch (e) {
        if (e instanceof AccountError) return json({ error: e.message }, e.status);
        return json({ error: e instanceof Error ? e.message : String(e) }, 502);
      }
    }

    let r;
    try {
      r = (await resolveAccount(env, req.headers.get("x-account") ?? q.get("account"))).rettiwt;
    } catch (e) {
      if (e instanceof AccountError) return json({ error: e.message }, e.status);
      throw e;
    }
    // Never trim: "next" continues after everything X sent, so trimmed items would be lost.
    const list = (d: { list: unknown[]; next?: string }) => json({ list: d.list, next: d.next });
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
      if (req.method === "GET" && path === "/home/recommended") return list(await homeFeed(r, "recommended", count, cursor));
      if (req.method === "GET" && path === "/home/followed") return list(await homeFeed(r, "followed", count, cursor));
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
        const { scheduleDate, ...tweet } = b; // scheduleDate: old name of scheduleFor
        const when = b.scheduleFor ?? scheduleDate;
        if (!b.text || !when) return json({ error: "text and scheduleFor required" }, 400);
        const scheduleFor = new Date(when);
        // Written so that an invalid date (NaN) is refused too.
        if (!(scheduleFor.getTime() > Date.now())) {
          return json({ error: "scheduleFor must be a valid date in the future" }, 400);
        }
        return json({ id: await r.tweet.schedule({ ...tweet, scheduleFor }) });
      }
      if (req.method === "POST" && path === "/upload") {
        const b = await body();
        if (!b.base64) return json({ error: "base64 required" }, 400);
        return json({ mediaId: await r.tweet.upload(decodeBase64(b.base64)) });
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
      if (req.method === "POST" && path === "/list") {
        const b = await body();
        if (!b.name) return json({ error: "name required" }, 400);
        const isPrivate = Boolean(b.isPrivate ?? b.private); // private: old name of isPrivate
        return json({ id: await r.list.create({ name: b.name, description: b.description, isPrivate }) });
      }
      if (req.method === "DELETE" && (m = path.match(/^\/list\/(\d+)$/))) return ok(await r.list.delete(m[1]));
      if (req.method === "POST" && (m = path.match(/^\/list\/(\d+)\/members\/(\d+)$/)))
        return ok(await r.list.addMember(m[1], m[2]));
      if (req.method === "DELETE" && (m = path.match(/^\/list\/(\d+)\/members\/(\d+)$/)))
        return ok(await r.list.removeMember(m[1], m[2]));
      if (req.method === "POST" && (m = path.match(/^\/list\/(\d+)\/(mute|unmute)$/)))
        return ok(await (r.list as any)[m[2]](m[1]));

      return json({ error: "not found", routes: ROUTES }, 404);
    } catch (e) {
      const status = e instanceof AccountError ? e.status : 502;
      return json({ error: e instanceof Error ? e.message : String(e) }, status);
    }
  },
};
