// Rettiwt-API as a Cloudflare Worker.
// Secrets: RETTIWT_API_KEY (base64 X cookies, optional - guest mode without it)
//          WORKER_TOKEN   (bearer token required on every route except /)
import { Rettiwt } from "rettiwt-api";

interface Env {
  RETTIWT_API_KEY?: string;
  WORKER_TOKEN?: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path === "/") {
      return json({
        ok: true,
        service: "rettiwt-worker",
        authenticated: Boolean(env.RETTIWT_API_KEY),
        routes: [
          "GET /user/:username",
          "GET /search?q=&count=",
          "GET /home/recommended?count=",
          "GET /home/followed?count=",
          "POST /post {text}",
          "POST /like/:tweetId",
          "POST /retweet/:tweetId",
        ],
      });
    }

    if (!env.WORKER_TOKEN || req.headers.get("authorization") !== `Bearer ${env.WORKER_TOKEN}`) {
      return json({ error: "unauthorized" }, 401);
    }

    const rettiwt = new Rettiwt(env.RETTIWT_API_KEY ? { apiKey: env.RETTIWT_API_KEY } : undefined);
    const count = Math.min(Number(url.searchParams.get("count") ?? 20) || 20, 100);

    try {
      const userMatch = path.match(/^\/user\/([\w]+)$/);
      if (req.method === "GET" && userMatch) {
        return json(await rettiwt.user.details(userMatch[1]));
      }
      if (req.method === "GET" && path === "/search") {
        const q = url.searchParams.get("q");
        if (!q) return json({ error: "q required" }, 400);
        const res = await rettiwt.tweet.search({ includeWords: q.split(/\s+/), count });
        return json(res.list);
      }
      if (req.method === "GET" && path === "/home/recommended") {
        const res = await rettiwt.user.recommended();
        return json(res.list.slice(0, count));
      }
      if (req.method === "GET" && path === "/home/followed") {
        const res = await rettiwt.user.followed();
        return json(res.list.slice(0, count));
      }
      if (req.method === "POST" && path === "/post") {
        const body = (await req.json().catch(() => null)) as { text?: string } | null;
        if (!body?.text) return json({ error: "text required" }, 400);
        return json(await rettiwt.tweet.post({ text: body.text }));
      }
      const likeMatch = path.match(/^\/like\/(\d+)$/);
      if (req.method === "POST" && likeMatch) {
        return json({ ok: await rettiwt.tweet.like(likeMatch[1]) });
      }
      const rtMatch = path.match(/^\/retweet\/(\d+)$/);
      if (req.method === "POST" && rtMatch) {
        return json({ ok: await rettiwt.tweet.retweet(rtMatch[1]) });
      }
      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 502);
    }
  },
};
