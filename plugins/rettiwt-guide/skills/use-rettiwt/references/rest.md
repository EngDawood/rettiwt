# REST API

Base URL: `https://rettiwt.engdawood.workers.dev`

`GET /api` lists every route and needs no token. Read it for paths and body
fields; this file holds only what it does not say.

## Token

Send `Authorization: Bearer $RETTIWT_API`, or an API key (`rtw_...`) from the
environment. Keep the token in the environment: have the shell expand it, and
print neither it nor the command that holds it. If there is none, ask the user
to add one to the environment's settings, and keep it out of the chat.

`RETTIWT_API` reaches every account and the management routes. An API key
reaches only its own accounts, which is enough for everything in this file.

Choose the account with the `X-Account` header.

## Post with an image or video

1. `POST /upload {base64}` returns `mediaId`.
2. Optional: `POST /media/<mediaId>/metadata {altText}`.
3. `POST /post {text, media: [{id: "<mediaId>"}]}` returns the post's `id`.
   `replyTo` and `quote` work here too.

`text` is required, even with media. The rules under "Write" in SKILL.md apply
to REST in full.

## Cancel a scheduled post

`POST /unschedule/<id>`, with the id returned when it was scheduled. The worker
cannot list scheduled posts. Without the id, the user cancels it on x.com,
among their own scheduled posts.

## Ids and usernames

`/follow`, `/unfollow` and list members take numeric ids. Get one from
`GET /user/<username>`. The other `/user/...` routes take either;
`/user/<username>/about` takes a username.
