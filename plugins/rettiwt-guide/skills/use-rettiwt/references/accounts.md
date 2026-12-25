# Accounts, keys and connecting

The user does all of this in the dashboard:
`https://rettiwt.engdawood.workers.dev/dashboard`. They log in with a code sent
by email, or with `RETTIWT_API`. Guide them through it. X tokens and keys give
full use of an account, so they go into the dashboard form, never into the chat.

## Replace an account's X tokens

1. In a browser logged in to that X account, open developer tools, then
   Application > Cookies > `https://x.com`.
2. Copy `auth_token`, `ct0` and `twid`. All three are needed.
3. In the dashboard: Accounts > the account > **Replace tokens**, then **Test**.

Done when `x_accounts_list` shows the account with `status: "ok"`. Logging out
of that browser session ends the tokens too. The new tokens must belong to the
same X user; a different user is added as a new account.

## Give a key access to an account

Each account has a key of its own. For one key with several accounts: API keys >
**New API key**, or edit the key's accounts. The first enabled account is the key's
default.

## Connect the MCP server

- URL: `https://rettiwt.engdawood.workers.dev/mcp`, Streamable HTTP.
- Send an API key as `Authorization: Bearer <key>`. For a client that cannot
  send headers, add `?token=<key>` to the URL. URLs end up in logs, so use an
  API key there and keep `RETTIWT_API` for headers.

Reconnect the server after a worker update, so the client loads the new tools.

## Usage

The Usage page shows requests per day and endpoint, by key and account, for 90
days.
