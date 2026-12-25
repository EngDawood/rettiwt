# rettiwt

Rettiwt-API (Rishikant181/Rettiwt-API, MIT) wrapped as a Cloudflare Worker:
search, home feeds (For You / Following), posting, likes, retweets, bookmarks,
follow/unfollow, DMs, lists, profile updates. Full route list at `GET /`.

All routes except `/` need `Authorization: Bearer <WORKER_TOKEN>`.

Secrets:
- `WORKER_TOKEN`: bearer token for this worker
- `RETTIWT_API_KEY`: base64 X cookies (auth_token, ct0, ...). Without it,
  guest mode only: user details work; search/home/post need the session.

Deploy:
```
npx wrangler deploy
npx wrangler secret put WORKER_TOKEN
npx wrangler secret put RETTIWT_API_KEY
```

## Multiple accounts
One secret per account: `RETTIWT_API_KEY` (default), `RETTIWT_API_KEY_MUSE`,
`RETTIWT_API_KEY_WORK`, ... Select per request with header `X-Account: muse`
or `?account=muse`. `GET /` lists configured account names (never the keys).
