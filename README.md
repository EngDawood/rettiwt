# rettiwt

Rettiwt-API (Rishikant181/Rettiwt-API, MIT) wrapped as a Cloudflare Worker:
REST routes, a dashboard for managing X accounts/tokens, and an MCP server.
Search, home feeds (For You / Following), posting, likes, retweets,
bookmarks, follow/unfollow, DMs, lists, profile updates.
Full REST route list at `GET /api`. `count` is what X is asked for; it may
return more or fewer.

## Dashboard

`GET /dashboard` — add accounts (auth_token + ct0 + twid, or a full Rettiwt api
key / cookie string), enable/disable, rename, replace token, test, delete.
All three cookies come from the browser dev tools on x.com (Application >
Cookies); `twid` looks like `u%3D1234567890` and Rettiwt rejects a session
without it ("Invalid authentication data"). The name is optional: the username is fetched automatically on add.
Accounts are stored in the `ACCOUNTS` KV namespace (auto-provisioned by
wrangler from `wrangler.jsonc`; if your wrangler version requires an id,
create one with `npx wrangler kv namespace create ACCOUNTS` and put its id
in `wrangler.jsonc`). The dashboard asks for `WORKER_TOKEN` and keeps it in
`sessionStorage` only. Token values are never returned to the browser.
Design mirrors EngDawood/freecrawl (shadcn neutral tokens, IBM Plex Sans Arabic).

## MCP

`POST /mcp` — stateless Streamable HTTP MCP server (same pattern as
mcp-worker), tools: `x_accounts_list`, `x_me`, `x_user`, `x_search`,
`x_home_recommended`, `x_home_followed`, `x_timeline`, `x_bookmarks`,
`x_dm_inbox`, `x_post`, `x_like`, `x_retweet`, `x_follow`, `x_unfollow`.
Every tool takes an optional `account` name. Auth: `RETTIWT_API`, accepted as `Authorization: Bearer <token>`,
`x-api-key`, `api-key`, or `?token=`.

Client config example:

```json
{
  "mcpServers": {
    "rettiwt": {
      "url": "https://rettiwt.<your-subdomain>.workers.dev/mcp",
      "headers": { "Authorization": "Bearer <RETTIWT_API>" }
    }
  }
}
```

## Environment variables / secrets

- `RETTIWT_API` — bearer token controlling the worker: REST + MCP
  authentication. Required.
- `WORKER_TOKEN` — dashboard password (falls back to `RETTIWT_API`).
- `AUTH_TOKEN` + `CT0` + `TWID` — optional X session cookies, all three needed. If `AUTH_TOKEN` is
  set, it is the MAIN/default account.
- `RETTIWT_API_KEY`, `RETTIWT_API_KEY_<NAME>` — legacy equivalents; the
  `<NAME>` form defines a named env account.

Account resolution per request (`X-Account` header / `?account=` / MCP
`account` param): named enabled dashboard account ->
`RETTIWT_API_KEY_<NAME>` -> default: `AUTH_TOKEN`+`CT0`+`TWID` -> `RETTIWT_API_KEY` -> first enabled dashboard account -> guest mode
(user details only; search/home/post need a session).

## Deploy

```
npx wrangler deploy
npx wrangler secret put RETTIWT_API
npx wrangler secret put WORKER_TOKEN
# optional main account:
npx wrangler secret put AUTH_TOKEN
npx wrangler secret put CT0
npx wrangler secret put TWID
# or:
npx wrangler secret put RETTIWT_API
npx wrangler secret put WORKER_TOKEN
```

## Security warning

Dashboard tokens are X session credentials stored in KV — anyone with
`RETTIWT_API` can add/replace accounts and call MCP tools; anyone with it
can act on the accounts (post, like, follow...). Use long random values
for both, never commit them, and treat a leaked X `auth_token` as a leaked
password: log out all sessions / change the password to revoke it.
