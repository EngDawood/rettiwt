# rettiwt

Rettiwt-API (Rishikant181/Rettiwt-API, MIT) wrapped as a Cloudflare Worker:
REST routes, a dashboard for managing X accounts/tokens, and an MCP server.
Search, home feeds (For You / Following), posting, likes, retweets,
bookmarks, follow/unfollow, DMs, lists, profile updates.
Full REST route list at `GET /`.

## Dashboard

`GET /dashboard` — add accounts (auth_token + ct0, or a full Rettiwt api
key / cookie string), enable/disable, rename, replace token, test, delete.
The name is optional: the username is fetched automatically on add.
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
Every tool takes an optional `account` name. Auth: `MCP_AUTH_TOKEN`
(falls back to `WORKER_TOKEN`), accepted as `Authorization: Bearer <token>`,
`x-api-key`, `api-key`, or `?token=`.

Client config example:

```json
{
  "mcpServers": {
    "rettiwt": {
      "url": "https://rettiwt.<your-subdomain>.workers.dev/mcp",
      "headers": { "Authorization": "Bearer <MCP_AUTH_TOKEN>" }
    }
  }
}
```

## Environment variables / secrets

- `WORKER_TOKEN` — protects REST routes and the dashboard API. Required.
- `MCP_AUTH_TOKEN` — protects `/mcp`; falls back to `WORKER_TOKEN`.
- `AUTH_TOKEN` + `CT0` — optional X session cookies. If `AUTH_TOKEN` is
  set, it is the MAIN/default account.
- `RETTIWT_API` — basic Rettiwt api key (base64 cookie string).
- `RETTIWT_API_KEY`, `RETTIWT_API_KEY_<NAME>` — legacy equivalents; the
  `<NAME>` form defines a named env account.

Account resolution per request (`X-Account` header / `?account=` / MCP
`account` param): named enabled dashboard account ->
`RETTIWT_API_KEY_<NAME>` -> default: `AUTH_TOKEN`+`CT0` -> `RETTIWT_API` ->
`RETTIWT_API_KEY` -> first enabled dashboard account -> guest mode
(user details only; search/home/post need a session).

## Deploy

```
npx wrangler deploy
npx wrangler secret put WORKER_TOKEN
npx wrangler secret put MCP_AUTH_TOKEN
# optional main account:
npx wrangler secret put AUTH_TOKEN
npx wrangler secret put CT0
# or:
npx wrangler secret put RETTIWT_API
```

## Security warning

Dashboard tokens are X session credentials stored in KV — anyone with
`WORKER_TOKEN` can add/replace accounts, and anyone with `MCP_AUTH_TOKEN`
can act on the accounts (post, like, follow...). Use long random values
for both, never commit them, and treat a leaked X `auth_token` as a leaked
password: log out all sessions / change the password to revoke it.
