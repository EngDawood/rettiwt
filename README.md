# rettiwt-worker

Rettiwt-API (Rishikant181/Rettiwt-API, MIT) wrapped as a Cloudflare Worker.

Routes (Bearer WORKER_TOKEN required except /):
- GET /user/:username
- GET /search?q=&count=
- GET /home/recommended?count=
- GET /home/followed?count=
- POST /post {text}
- POST /like/:tweetId
- POST /retweet/:tweetId

Secrets:
- WORKER_TOKEN: bearer token for this worker
- RETTIWT_API_KEY: base64 X cookies (auth_token+ct0...). Without it, guest mode only (user details works; search/home/post need it).

Deploy: npx wrangler deploy && npx wrangler secret put WORKER_TOKEN && npx wrangler secret put RETTIWT_API_KEY
