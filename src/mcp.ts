// MCP endpoint, same pattern as EngDawood mcp-worker (telegram-mcp-worker):
// @modelcontextprotocol/sdk McpServer + WebStandardStreamableHTTPServerTransport,
// stateless, fresh server per request, bearer auth (see isMcpAuthorized).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import {
  Env,
  envAccountNames,
  homeFeed,
  loadStoredAccounts,
  maskAccount,
  resolveAccount,
} from "./accounts.js";

/** Token accepted as Bearer / x-api-key / api-key / ?token= (mcp-worker style). */
export function isMcpAuthorized(request: Request, token: string): boolean {
  if (request.headers.get("authorization") === `Bearer ${token}`) return true;
  if (request.headers.get("x-api-key") === token) return true;
  if (request.headers.get("api-key") === token) return true;
  if (new URL(request.url).searchParams.get("token") === token) return true;
  return false;
}

const accountParam = z
  .string()
  .optional()
  .describe("Account name from the dashboard/env; omit for the default (main) account");
const countParam = z.number().int().min(1).max(100).optional().describe("Items to ask X for (default 20); X may return more or fewer");
const cursorParam = z.string().optional().describe("Pagination cursor from a previous response");

function text(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function buildServer(env: Env): McpServer {
  const server = new McpServer({ name: "rettiwt", version: "1.0.0" });

  const tool = (
    name: string,
    description: string,
    schema: Record<string, z.ZodTypeAny>,
    fn: (args: any, r: any) => Promise<unknown>,
    write = false
  ) => {
    server.tool(
      name,
      description,
      schema,
      { readOnlyHint: !write, destructiveHint: false, openWorldHint: true },
      async (args: any) => {
        try {
          const resolved = await resolveAccount(env, args?.account);
          return text(await fn(args, resolved.rettiwt));
        } catch (e) {
          return {
            content: [
              { type: "text" as const, text: e instanceof Error ? e.message : String(e) },
            ],
            isError: true,
          };
        }
      }
    );
  };

  // Never trim: "next" continues after everything X sent, so trimmed items would be lost.
  const listOf = (d: { list: unknown[]; next?: string }) => ({ list: d.list, next: d.next });

  server.tool(
    "x_accounts_list",
    "List configured X accounts (dashboard + env names, enabled state; never token values).",
    { account: accountParam },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async () => {
      const stored = await loadStoredAccounts(env);
      return text({
        dashboard: stored.map(maskAccount),
        env: envAccountNames(env),
        kvConfigured: Boolean(env.ACCOUNTS),
      });
    }
  );

  tool("x_me", "Get the logged-in account's own profile.", { account: accountParam },
    (_a, r) => r.user.details());
  tool("x_user", "Get an X user profile by username or id.",
    { account: accountParam, username: z.string().describe("Username or numeric id") },
    (a, r) => r.user.details(a.username));
  tool("x_search", "Search X posts by keywords.",
    { account: accountParam, query: z.string(), count: countParam, cursor: cursorParam },
    async (a, r) => listOf(await r.tweet.search({ includeWords: a.query.split(/\s+/) }, a.count ?? 20, a.cursor)));
  tool("x_home_recommended", "Home timeline, For You feed of the account.",
    { account: accountParam, count: countParam, cursor: cursorParam },
    async (a, r) => listOf(await homeFeed(r, "recommended", a.count ?? 20, a.cursor)));
  tool("x_home_followed", "Home timeline, Following feed of the account.",
    { account: accountParam, count: countParam, cursor: cursorParam },
    async (a, r) => listOf(await homeFeed(r, "followed", a.count ?? 20, a.cursor)));
  tool("x_timeline", "A user's post timeline by numeric user id.",
    { account: accountParam, user_id: z.string(), count: countParam, cursor: cursorParam },
    async (a, r) => listOf(await r.user.timeline(a.user_id, a.count ?? 20, a.cursor)));
  tool("x_bookmarks", "The account's bookmarked posts.",
    { account: accountParam, count: countParam, cursor: cursorParam },
    async (a, r) => listOf(await r.user.bookmarks(a.count ?? 20, a.cursor)));
  tool("x_dm_inbox", "The account's direct-message inbox.",
    { account: accountParam, cursor: cursorParam },
    (a, r) => r.dm.inbox(a.cursor));

  tool("x_post", "WRITE: publish a post on the account. Optionally reply to or quote a post id.",
    {
      account: accountParam,
      text: z.string().describe("Post text"),
      reply_to: z.string().optional().describe("Post id to reply to"),
      quote: z.string().optional().describe("Post id to quote"),
    },
    async (a, r) => ({ id: await r.tweet.post({ text: a.text, replyTo: a.reply_to, quote: a.quote }) }),
    true);
  tool("x_like", "WRITE: like a post as the account.",
    { account: accountParam, tweet_id: z.string() },
    async (a, r) => ({ ok: await r.tweet.like(a.tweet_id) }), true);
  tool("x_retweet", "WRITE: repost a post as the account.",
    { account: accountParam, tweet_id: z.string() },
    async (a, r) => ({ ok: await r.tweet.retweet(a.tweet_id) }), true);
  tool("x_follow", "WRITE: follow a user (numeric id) as the account.",
    { account: accountParam, user_id: z.string() },
    async (a, r) => ({ ok: await r.user.follow(a.user_id) }), true);
  tool("x_unfollow", "WRITE: unfollow a user (numeric id) as the account.",
    { account: accountParam, user_id: z.string() },
    async (a, r) => ({ ok: await r.user.unfollow(a.user_id) }), true);

  return server;
}

export async function handleMcp(request: Request, env: Env): Promise<Response> {
  const token = env.RETTIWT_API || env.WORKER_TOKEN;
  if (!token) {
    return new Response(
      JSON.stringify({ error: "server_misconfigured: set RETTIWT_API" }),
      { status: 500, headers: { "content-type": "application/json" } }
    );
  }
  if (!isMcpAuthorized(request, token)) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  const server = buildServer(env);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await server.close().catch(() => undefined);
  }
}
