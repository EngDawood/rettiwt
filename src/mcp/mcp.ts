// MCP endpoint, same pattern as EngDawood mcp-worker (telegram-mcp-worker):
// @modelcontextprotocol/sdk McpServer + WebStandardStreamableHTTPServerTransport,
// stateless, fresh server per request. The caller is already authenticated.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import {
  envAccountNames,
  type Principal,
  publicAccount,
  type Resolved,
  visibleAccounts,
  withAccount,
} from "../accounts/accounts.js";
import type { Env } from "../shared/env.js";
import { errorMessage } from "../shared/errors.js";
import { ownProfile, userId } from "../x/client.js";
import { homeFeed } from "../x/feed.js";
import { readPost } from "../x/fxembed.js";
import { createPost, schedulePost, searchFilter } from "../x/posts.js";

const accountParam = z
  .string()
  .optional()
  .describe("Account name from x_accounts_list; omit for your default account");
const countParam = z.number().int().min(1).max(100).optional().describe("Items to ask X for (default 20); X may return more or fewer");
const userParam = z.string().describe("Username or numeric id");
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

async function respond(run: () => Promise<unknown>) {
  try {
    return text(await run());
  } catch (e) {
    return { content: [{ type: "text" as const, text: errorMessage(e) }], isError: true };
  }
}

function buildServer(env: Env, ctx: ExecutionContext, principal: Principal): McpServer {
  const server = new McpServer({ name: "rettiwt", version: "1.0.0" });

  const tool = (
    name: string,
    description: string,
    schema: Record<string, z.ZodTypeAny>,
    fn: (args: any, r: any, account: Resolved) => Promise<unknown>,
    write = false,
    destructive = false
  ) => {
    server.tool(
      name,
      description,
      schema,
      { readOnlyHint: !write, destructiveHint: destructive, openWorldHint: true },
      (args: any) =>
        respond(() =>
          withAccount(env, ctx, principal, args?.account, `mcp ${name}`, (r, account) => fn(args, r, account)))
    );
  };

  // Never trim: "next" continues after everything X sent, so trimmed items would be lost.
  const listOf = (d: { list: unknown[]; next?: string }) => ({ list: d.list, next: d.next });

  server.tool(
    "x_accounts_list",
    "List the X accounts you can use, the default one first (never token values).",
    {},
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async () => {
      const accounts = (await visibleAccounts(env, principal)).map(publicAccount);
      return text(principal.kind === "admin" ? { accounts, env: envAccountNames(env) } : { accounts });
    }
  );

  tool("x_me", "Get the logged-in account's own profile.", { account: accountParam },
    (_a, r, { username }) => ownProfile(r, username));
  tool("x_user", "Get an X user profile by username or id.",
    { account: accountParam, username: z.string().describe("Username or numeric id") },
    (a, r) => r.user.details(a.username));
  tool("x_search", "Search X posts by words and/or filters. Give query, from, to, mentions or hashtags.",
    {
      account: accountParam,
      query: z.string().optional().describe("Words the post must contain"),
      from: z.string().optional().describe("Usernames, comma separated"),
      to: z.string().optional().describe("Replies to these usernames, comma separated"),
      mentions: z.string().optional().describe("Usernames, comma separated"),
      hashtags: z.string().optional().describe("Hashtags, comma separated"),
      since: z.string().optional().describe("ISO date"),
      until: z.string().optional().describe("ISO date"),
      lang: z.string().optional().describe("Language code, e.g. ar or en"),
      min_likes: z.number().int().optional(),
      min_retweets: z.number().int().optional(),
      min_replies: z.number().int().optional(),
      top: z.boolean().optional().describe("Top posts instead of latest"),
      count: countParam,
      cursor: cursorParam,
    },
    async ({ query, account: _, count, cursor, ...filters }, r) =>
      listOf(await r.tweet.search(searchFilter({ ...filters, q: query }), count ?? 20, cursor)));
  server.tool(
    "x_post_details",
    "Get one post by id, optionally with a translation of it and of the post it quotes. " +
      'source: "fxembed" in the result means X refused the account and a public copy was used.',
    {
      account: accountParam,
      tweet_id: z.string(),
      translate_to: z.string().optional().describe("Language code to translate to, e.g. ar"),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    (a) =>
      respond(() =>
        readPost(env, a.tweet_id, a.translate_to, () =>
          withAccount(env, ctx, principal, a.account, "mcp x_post_details", (r) => r.tweet.details(a.tweet_id))))
  );
  tool("x_post_replies", "Replies to a post.",
    { account: accountParam, tweet_id: z.string(), cursor: cursorParam },
    async (a, r) => listOf(await r.tweet.replies(a.tweet_id, a.cursor)));
  tool("x_home_recommended", "Home timeline, For You feed of the account.",
    { account: accountParam, count: countParam, cursor: cursorParam },
    async (a, r, account) => listOf(await homeFeed(env, account, r, "recommended", a.count ?? 20, a.cursor)));
  tool("x_home_followed", "Home timeline, Following feed of the account.",
    { account: accountParam, count: countParam, cursor: cursorParam },
    async (a, r, account) => listOf(await homeFeed(env, account, r, "followed", a.count ?? 20, a.cursor)));
  tool("x_timeline", "A user's posts.",
    { account: accountParam, user_id: userParam, count: countParam, cursor: cursorParam },
    async (a, r) => listOf(await r.user.timeline(await userId(r, a.user_id), a.count ?? 20, a.cursor)));
  tool("x_followers", "Followers of a user.",
    { account: accountParam, user_id: userParam, count: countParam, cursor: cursorParam },
    async (a, r) => listOf(await r.user.followers(await userId(r, a.user_id), a.count ?? 20, a.cursor)));
  tool("x_following", "Accounts a user follows.",
    { account: accountParam, user_id: userParam, count: countParam, cursor: cursorParam },
    async (a, r) => listOf(await r.user.following(await userId(r, a.user_id), a.count ?? 20, a.cursor)));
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
    async (a, r) => ({ id: await createPost(r, { text: a.text, replyTo: a.reply_to, quote: a.quote }) }),
    true);
  tool("x_schedule_post", "WRITE: schedule a post for later on the account. Optionally quote a post id; replies cannot be scheduled.",
    {
      account: accountParam,
      text: z.string().describe("Post text"),
      schedule_for: z.string().describe("ISO date and time with time zone, in the future"),
      quote: z.string().optional().describe("Post id to quote; the text can then have 256 characters"),
    },
    async (a, r) => ({ id: await schedulePost(r, { text: a.text, scheduleFor: a.schedule_for, quote: a.quote }) }), true);
  tool("x_delete_post", "WRITE: permanently delete one of the account's own posts.",
    { account: accountParam, tweet_id: z.string() },
    async (a, r) => ({ ok: await r.tweet.unpost(a.tweet_id) }), true, true);
  tool("x_unlike", "WRITE: remove the account's like from a post.",
    { account: accountParam, tweet_id: z.string() },
    async (a, r) => ({ ok: await r.tweet.unlike(a.tweet_id) }), true);
  tool("x_unretweet", "WRITE: undo a repost of the account.",
    { account: accountParam, tweet_id: z.string() },
    async (a, r) => ({ ok: await r.tweet.unretweet(a.tweet_id) }), true);
  tool("x_bookmark", "WRITE: bookmark a post as the account.",
    { account: accountParam, tweet_id: z.string() },
    async (a, r) => ({ ok: await r.tweet.bookmark(a.tweet_id) }), true);
  tool("x_like", "WRITE: like a post as the account.",
    { account: accountParam, tweet_id: z.string() },
    async (a, r) => ({ ok: await r.tweet.like(a.tweet_id) }), true);
  tool("x_retweet", "WRITE: repost a post as the account.",
    { account: accountParam, tweet_id: z.string() },
    async (a, r) => ({ ok: await r.tweet.retweet(a.tweet_id) }), true);
  tool("x_follow", "WRITE: follow a user as the account.",
    { account: accountParam, user_id: userParam },
    async (a, r) => ({ ok: await r.user.follow(await userId(r, a.user_id)) }), true);
  tool("x_unfollow", "WRITE: unfollow a user as the account.",
    { account: accountParam, user_id: userParam },
    async (a, r) => ({ ok: await r.user.unfollow(await userId(r, a.user_id)) }), true);

  return server;
}

export async function handleMcp(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  principal: Principal
): Promise<Response> {
  const server = buildServer(env, ctx, principal);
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
