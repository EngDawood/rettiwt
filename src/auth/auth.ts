// Who is calling: the master token (RETTIWT_API), an API key limited to some
// accounts, or a dashboard session (login code by email).
import type { Principal } from "../accounts/accounts.js";
import { type Env, store } from "../shared/env.js";
import { AccountError } from "../shared/errors.js";
import { sha256 } from "../store/crypto.js";

const COOKIE = "__Host-rettiwt";
const SESSION_SECONDS = 7 * 24 * 60 * 60;

const adminEmail = (env: Env) => env.ADMIN_EMAIL?.trim().toLowerCase() || undefined;

/** Tokens that open the dashboard. WORKER_TOKEN stops working once email login is set up. */
function dashboardTokens(env: Env): string[] {
  const tokens = [env.RETTIWT_API, adminEmail(env) && env.RETTIWT_API ? undefined : env.WORKER_TOKEN];
  return tokens.filter((t): t is string => Boolean(t));
}

const tokenSubject = async (token: string) => `token:${await sha256(token)}`;

async function matches(given: string, tokens: string[]): Promise<boolean> {
  // Comparing hashes, so timing says nothing about the token itself.
  const hash = await sha256(given);
  return (await Promise.all(tokens.map(sha256))).includes(hash);
}

function requestToken(req: Request, allowQuery: boolean): string | undefined {
  return (
    req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ??
    req.headers.get("x-api-key") ??
    req.headers.get("api-key") ??
    (allowQuery ? new URL(req.url).searchParams.get("token") : null) ??
    undefined
  );
}

/** Caller of the X routes and MCP. `allowQuery` accepts ?token= for MCP clients without headers. */
export async function authenticate(req: Request, env: Env, allowQuery = false): Promise<Principal | null> {
  const token = requestToken(req, allowQuery);
  if (!token) return null;
  const master = env.RETTIWT_API || env.WORKER_TOKEN;
  if (master && (await matches(token, [master]))) return { kind: "admin" };
  const key = await store(env).findKey(token);
  return key && { kind: "key", ...key };
}

const sessionCookie = (req: Request) =>
  req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`))?.[1];

const setCookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;

/** Management API: a dashboard session, or a dashboard token as Bearer. API keys never qualify. */
export async function isManager(req: Request, env: Env): Promise<boolean> {
  const token = requestToken(req, false);
  if (token) return matches(token, dashboardTokens(env));
  const cookie = sessionCookie(req);
  if (!cookie) return false;
  if (req.method !== "GET" && !sameOrigin(req)) return false;
  // A session ends early when its email or token is no longer configured.
  const subject = await store(env).sessionSubject(cookie);
  if (!subject) return false;
  const valid = await Promise.all(dashboardTokens(env).map(tokenSubject));
  return subject === `email:${adminEmail(env)}` || valid.includes(subject);
}

const sameOrigin = (req: Request) => req.headers.get("origin") === new URL(req.url).origin;

const maskEmail = (email: string) => email.replace(/^(.)[^@]*/, "$1•••");

const loggedIn = (session: string) =>
  Response.json({ ok: true }, { headers: { "set-cookie": setCookie(session, SESSION_SECONDS) } });

/** /auth/*: login and logout of the dashboard. */
export async function handleAuth(req: Request, env: Env, path: string): Promise<Response> {
  if (path === "/auth/session" && req.method === "GET") {
    const email = adminEmail(env);
    return Response.json({
      loggedIn: await isManager(req, env),
      email: email ? maskEmail(email) : null,
      tokenName: env.RETTIWT_API && email ? "RETTIWT_API" : "WORKER_TOKEN",
    });
  }
  if (req.method !== "POST") throw new AccountError("not found", 404);
  if (!sameOrigin(req)) throw new AccountError("cross-origin request refused", 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  switch (path) {
    case "/auth/email": {
      const email = adminEmail(env);
      if (!email || !env.EMAIL) throw new AccountError("email login is not configured", 501);
      const login = await store(env).startLogin(`email:${email}`, req.headers.get("cf-connecting-ip") ?? "local");
      if (!login) throw new AccountError("too many codes requested; try again later", 429);
      const text =
        `Your rettiwt dashboard login code is ${login.code}\n\n` +
        `It works once, for 10 minutes. If you did not ask for it, ignore this email: ` +
        `the code is useless without the browser that requested it.`;
      try {
        await env.EMAIL.send({
          to: email,
          from: { email: env.LOGIN_FROM || email, name: "rettiwt" },
          subject: "Your rettiwt login code",
          text,
          html: text.split("\n\n").map((p) => `<p>${p.replace(login.code, `<b>${login.code}</b>`)}</p>`).join(""),
        });
      } catch (e) {
        console.error("login email failed:", e);
        throw new AccountError("the login email could not be sent; log in with the token instead", 502);
      }
      return Response.json({ id: login.id });
    }
    case "/auth/verify": {
      const code = String(body.code ?? "").replace(/\s/g, "");
      const session = await store(env).finishLogin(String(body.id ?? ""), code);
      if (!session) throw new AccountError("wrong or expired code", 401);
      return loggedIn(session);
    }
    case "/auth/token": {
      const token = String(body.token ?? "").trim();
      if (!token || !(await matches(token, dashboardTokens(env)))) throw new AccountError("wrong token", 401);
      return loggedIn(await store(env).createSession(await tokenSubject(token)));
    }
    case "/auth/logout": {
      const cookie = sessionCookie(req);
      if (cookie) await store(env).endSession(cookie);
      return Response.json({ ok: true }, { headers: { "set-cookie": setCookie("", 0) } });
    }
  }
  throw new AccountError("not found", 404);
}
