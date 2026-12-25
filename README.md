# rettiwt

Rettiwt-API (Rishikant181/Rettiwt-API, MIT) wrapped as a Cloudflare Worker:
REST routes, an MCP server, and a dashboard for managing X accounts, API keys
and usage. Search, home feeds, posting and scheduling, likes, retweets,
bookmarks, follows, DMs, lists, profile updates.
Full REST route list at `GET /api`. `count` is what X is asked for; it may
return more or fewer. X ignores it on the home feeds, so there the worker keeps
the rest of the page for 15 minutes and `next` continues in it.

## Tokens

| Token | Gives access to |
| --- | --- |
| `RETTIWT_API` (secret) | Everything: every account over REST and MCP, and the management API |
| API key (`rtw_...`, made in the dashboard) | REST and MCP, only for the accounts assigned to it |
| Dashboard login | The management API, from the browser that logged in |

Send a token as `Authorization: Bearer <token>` or `x-api-key`. `/mcp` also
takes `?token=` for clients that cannot send headers; URLs end up in logs, so
use an API key there, never `RETTIWT_API`.

## Dashboard

`GET /dashboard`. Log in with a one-time code sent to `ADMIN_EMAIL`, or with
`RETTIWT_API`. A login lasts 7 days. A code works once, for 10 minutes and 5
attempts, only in the browser that asked for it; at most 10 are sent per hour.

- **Accounts**: add an X account with its `auth_token`, `ct0` and `twid`
  cookies (browser dev tools > Application > Cookies > https://x.com), or a
  cookie string / Rettiwt `API_KEY`. Each account gets an API key of its own.
  Its page shows its tokens, the keys that can use it and its usage. When X
  rejects the tokens, the account is marked and asks for new ones.
- **API keys**: create keys for one or more accounts, show, disable,
  regenerate or delete them.
- **Usage**: requests per day and endpoint, by key and account, for 90 days.

## Management API

Needs `RETTIWT_API` or a dashboard login.

```
GET    /api/accounts                POST   /api/accounts {name?, auth_token, ct0, twid} or {name?, api_key}
GET    /api/accounts/:id            PATCH  /api/accounts/:id {name?, enabled?, auth_token?, ct0?, twid?, api_key?}
GET    /api/accounts/:id/tokens     POST   /api/accounts/:id/test
DELETE /api/accounts/:id
GET    /api/keys                    POST   /api/keys {name, accountIds}
GET    /api/keys/:id/token          PATCH  /api/keys/:id {name?, enabled?, accountIds?}
POST   /api/keys/:id/regenerate     DELETE /api/keys/:id
GET    /api/usage?days=&key=&account=
```

## Choosing the account

`X-Account` header, `?account=`, or the MCP `account` parameter: a name,
username or id. Without one:

- an API key uses the first enabled account assigned to it;
- `RETTIWT_API` uses `AUTH_TOKEN`+`CT0`+`TWID`, then `RETTIWT_API_KEY`, then the
  first enabled dashboard account, then guest mode (user details only).

## MCP

`POST /mcp`, stateless Streamable HTTP. Tools:

- Read: `x_accounts_list`, `x_me`, `x_user`, `x_search`, `x_post_details`,
  `x_post_replies`, `x_home_recommended`, `x_home_followed`, `x_timeline`,
  `x_followers`, `x_following`, `x_bookmarks`, `x_dm_inbox`
- Write: `x_post`, `x_schedule_post`, `x_delete_post`, `x_like`, `x_unlike`,
  `x_retweet`, `x_unretweet`, `x_bookmark`, `x_follow`, `x_unfollow`

### Reading a post

`GET /tweet/:id?translate=ar`, or `translate_to` in `x_post_details`, adds
`translation` `{text, from, to}` to the post and to the post it quotes. It is
`null` when there is nothing to translate; `translationError` says why a
translation failed.

When X refuses the account, a public copy of the post is returned instead, with
`"source": "fxembed"` (for a reply, without `conversationId`). Both use [FxEmbed](https://docs.fxembed.com), which gets
the id of the post but nothing about the account.

### Posting

Limits, over MCP and REST:

- Posts over 280 characters need X Premium. X's refusal is returned as an error.
- A scheduled quote can have 256 characters, because the quoted post is added
  as a link at the end of the text. Replies cannot be scheduled.

```json
{
  "mcpServers": {
    "rettiwt": {
      "url": "https://rettiwt.<your-subdomain>.workers.dev/mcp",
      "headers": { "Authorization": "Bearer <API key>" }
    }
  }
}
```

## Claude plugin

`plugins/rettiwt-guide` teaches Claude to use these tools well: choosing the
account, X's limits, checking a post after sending it, and what to do on errors.
It holds the address of EngDawood's worker; change it in the plugin's
`references/` and README for your own. In Claude Code:

```
/plugin install rettiwt-guide --marketplace EngDawood/rettiwt
```

## Settings

Variables, in `wrangler.jsonc`:

- `ADMIN_EMAIL`: where login codes go. Anyone who can read this mailbox can log
  in. Without it, the dashboard password is `WORKER_TOKEN`.
- `LOGIN_FROM`: sender of the codes, on a domain enabled for Cloudflare Email
  Sending.

- `FXEMBED_API`: address of the FxEmbed API, or of your own copy of it. Remove
  it to turn translation and the backup reads off.

Secrets:

- `RETTIWT_API`: the master token. Required.
- `ENCRYPTION_KEY`: recommended. Encrypts X tokens and API keys in storage
  (AES-256-GCM); what is already saved gets encrypted too. Keep a copy: without
  it, X tokens must be entered again and API keys can no longer be shown.
- `WORKER_TOKEN`: dashboard password, only used without `ADMIN_EMAIL`.
- `AUTH_TOKEN` + `CT0` + `TWID`, `RETTIWT_API_KEY`, `RETTIWT_API_KEY_<NAME>`:
  optional X accounts set as secrets. Only `RETTIWT_API` can use them.

## Development

```
npm ci
npm run typecheck
npm test
npm run build
```

| Folder in `src/` | Holds |
| --- | --- |
| `index.ts` | Entry point: sends each request to its part |
| `app/` | The dashboard: plain HTML, CSS and JavaScript, served as static files. Everything in it is public; `_headers` holds its security headers |
| `accounts/` | X cookies, choosing the account of a request, running calls as it |
| `auth/` | Tokens, API keys and dashboard login |
| `admin/` | The management API |
| `x/` | The REST routes for X, posting, feeds, translation, the rettiwt client |
| `mcp/` | The MCP server and its tools |
| `store/` | The Durable Object with all state, and its encryption |
| `shared/` | Settings, errors and the JSON answer |
| `stubs/` | Replacements for packages that do not work in Workers |

The tests run the bundled worker locally, with X, FxEmbed and email replaced by
stand-ins: they need no account and send nothing. `test/mcp-tools.json` is the
tool list MCP clients see; after changing a tool on purpose, update it with
`npx vitest run -u`.

## Deploy

```
npx wrangler deploy
npx wrangler secret put RETTIWT_API
openssl rand -base64 32 | npx wrangler secret put ENCRYPTION_KEY
```

State lives in the `Store` Durable Object. Accounts saved by older versions in
the `ACCOUNTS` KV namespace are imported on first use and left there; once the
dashboard shows them, delete that copy:

```
npx wrangler kv key delete accounts --binding ACCOUNTS --remote
```

## Security

X tokens are session credentials: whoever has them, or an API key for the
account, can post, like, follow and read DMs as it. Use long random values,
never commit them, and treat a leaked `auth_token` as a leaked password: log
out all sessions on X or change the password to revoke it.
