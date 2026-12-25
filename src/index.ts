// rettiwt: Rettiwt-API (Rishikant181/Rettiwt-API, MIT) as a Cloudflare Worker.
// X routes and /mcp: RETTIWT_API (every account) or an API key (its accounts).
// /auth and /api: accounts, API keys and usage; see auth/auth.ts for login.
// /dashboard: static files in app/, served before this code runs.
import { publicAccount, visibleAccounts } from "./accounts/accounts.js";
import { handleAdmin } from "./admin/admin.js";
import { authenticate, handleAuth, isManager } from "./auth/auth.js";
import { handleMcp } from "./mcp/mcp.js";
import type { Env } from "./shared/env.js";
import { AccountError, errorMessage } from "./shared/errors.js";
import { json } from "./shared/http.js";
import { handleX, ROUTES } from "./x/routes.js";

export { Store } from "./store/store.js";

async function handle(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/$/, "") || "/";

  if (path === "/" && req.method === "GET" && url.searchParams.get("format") !== "json") {
    return Response.redirect(new URL("/dashboard", url).toString(), 302);
  }
  if (path === "/" || path === "/api") {
    return json({ ok: true, service: "rettiwt", dashboard: "/dashboard", mcp: "/mcp", routes: ROUTES });
  }
  if (path.startsWith("/auth/")) return handleAuth(req, env, path);
  if (path.startsWith("/api/")) {
    if (!(await isManager(req, env))) throw new AccountError("unauthorized", 401);
    return handleAdmin(req, env, path);
  }

  const principal = await authenticate(req, env, path === "/mcp");
  if (!principal) throw new AccountError("unauthorized", 401);
  if (path === "/mcp") return handleMcp(req, env, ctx, principal);
  if (path === "/accounts" && req.method === "GET") {
    return json({ accounts: (await visibleAccounts(env, principal)).map(publicAccount) });
  }
  return handleX(req, url, path, env, ctx, principal);
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await handle(req, env, ctx);
    } catch (e) {
      return json({ error: errorMessage(e) }, e instanceof AccountError ? e.status : 502);
    }
  },
};
