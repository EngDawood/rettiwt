// rettiwt: Rettiwt-API (Rishikant181/Rettiwt-API, MIT) as a Cloudflare Worker.
// X routes and /mcp: RETTIWT_API (every account) or an API key (its accounts).
// /dashboard, /auth and /api: accounts, API keys and usage; see auth/auth.ts for login.
import { publicAccount, visibleAccounts } from "./accounts/accounts.js";
import { handleAdmin } from "./admin/admin.js";
import { authenticate, handleAuth, isManager } from "./auth/auth.js";
import DASHBOARD_HTML from "./dashboard.html";
import { handleMcp } from "./mcp/mcp.js";
import type { Env } from "./shared/env.js";
import { AccountError, errorMessage } from "./shared/errors.js";
import { json } from "./shared/http.js";
import { handleX, ROUTES } from "./x/routes.js";

export { Store } from "./store/store.js";

function dashboard(): Response {
  // The page shows secrets: only its own script runs, and no other site can frame it.
  const nonce = crypto.randomUUID();
  return new Response(DASHBOARD_HTML.replace("__NONCE__", nonce), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "content-security-policy":
        `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline' https://fonts.googleapis.com; ` +
        "font-src https://fonts.gstatic.com; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    },
  });
}

async function handle(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/$/, "") || "/";

  if (path === "/" && req.method === "GET" && url.searchParams.get("format") !== "json") {
    return Response.redirect(new URL("/dashboard", url).toString(), 302);
  }
  if (path === "/" || path === "/api") {
    return json({ ok: true, service: "rettiwt", dashboard: "/dashboard", mcp: "/mcp", routes: ROUTES });
  }
  if (path === "/dashboard" && req.method === "GET") return dashboard();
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
