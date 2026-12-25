// Every X route: which library call it makes, what it answers, how usage names it.
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { defaultReply, startWorker, type TestWorker } from "./worker.js";

let w: TestWorker;
beforeAll(async () => {
  w = await startWorker();
  await w.addAccount("one", "11");
});
afterAll(() => w.stop());
beforeEach(() => {
  w.calls.length = 0;
  w.state.reply = defaultReply;
  w.state.fxembed = () => null;
});

const LIST = { list: [{ id: "1" }], next: "NEXT" };
const OK = { ok: true };
const PAGE = "?count=7&cursor=C";
const LOOKUP = "user.details";

/** method, path, usage label, library call, its arguments, answer, body */
type Row = [method: string, path: string, label: string, call: string, args: unknown[], answer: unknown, body?: unknown];

const userLists = ["affiliates", "followers", "following", "highlights", "media", "replies", "subscriptions", "timeline"];
const tweetActions = { like: "like", unlike: "unlike", retweet: "retweet", unretweet: "unretweet", bookmark: "bookmark", unbookmark: "unbookmark", delete: "unpost", unschedule: "unschedule" };

const ROWS: Row[] = [
  ["GET", "/me", "/me", LOOKUP, [], { id: "11", userName: "user11" }],
  ["GET", "/user/bob", "/user/:id", LOOKUP, ["bob"], { id: "42", userName: "bob" }],
  ["GET", "/user/bob/about", "/user/:id/about", "user.about", ["bob"], { from: "user.about" }],
  ...userLists.map((k): Row => ["GET", `/user/55/${k}${PAGE}`, `/user/:id/${k}`, `user.${k}`, ["55", 7, "C"], LIST]),
  ["GET", `/users/search${PAGE}&q=ann`, "/users/search", "user.search", ["ann", 7, "C"], LIST],
  ["GET", "/users/suggestions", "/users/suggestions", "user.suggestions", [], LIST],
  ["GET", `/home/recommended${PAGE}`, "/home/recommended", "user.recommended", ["C"], LIST],
  ["GET", `/home/followed${PAGE}`, "/home/followed", "user.followed", ["C"], LIST],
  ["GET", `/bookmarks${PAGE}`, "/bookmarks", "user.bookmarks", [7, "C"], LIST],
  ["GET", `/bookmark-folders${PAGE}`, "/bookmark-folders", "user.bookmarkFolders", ["C"], LIST],
  ["GET", `/bookmark-folders/a-1/tweets${PAGE}`, "/bookmark-folders/:id/tweets", "user.bookmarkFolderTweets", ["a-1", 7, "C"], LIST],
  ["GET", `/likes${PAGE}`, "/likes", "user.likes", [7, "C"], LIST],
  ["GET", `/lists${PAGE}`, "/lists", "user.lists", [7, "C"], LIST],
  ["POST", "/follow/5", "/follow/:id", "user.follow", ["5"], OK],
  ["POST", "/unfollow/5", "/unfollow/:id", "user.unfollow", ["5"], OK],
  ["POST", "/remove-follower/5", "/remove-follower/:id", "user.removeFollower", ["5"], OK],
  ["POST", "/profile", "/profile", "user.updateProfile", [{ name: "N" }], OK, { name: "N" }],
  ["POST", "/profile/image", "/profile/image", "user.updateProfileImage", ["AQI="], OK, { base64: "AQI=" }],
  ["POST", "/profile/banner", "/profile/banner", "user.updateProfileBanner", ["AQI="], OK, { base64: "AQI=" }],

  ["GET", "/tweet/99", "/tweet/:id", "tweet.details", ["99"], { id: "99", fullText: "hi", url: "https://x.com/a/status/99" }],
  ["GET", "/tweet/99/replies?cursor=C", "/tweet/:id/replies", "tweet.replies", ["99", "C"], LIST],
  ["GET", "/tweet/99/history", "/tweet/:id/history", "tweet.history", ["99"], { from: "tweet.history" }],
  ["GET", `/tweet/99/likers${PAGE}`, "/tweet/:id/likers", "tweet.likers", ["99", 7, "C"], LIST],
  ["GET", `/tweet/99/retweeters${PAGE}`, "/tweet/:id/retweeters", "tweet.retweeters", ["99", 7, "C"], LIST],
  ["GET", `/search${PAGE}&q=a%20b&from=@ann`, "/search", "tweet.search", [{ includeWords: ["a", "b"], fromUsers: ["ann"] }, 7, "C"], LIST],
  ["POST", "/post", "/post", "tweet.post", [{ text: "hi", replyTo: "3" }], { id: "900" }, { text: "hi", replyTo: "3" }],
  ["POST", "/schedule", "/schedule", "tweet.schedule", [{ text: "hi", scheduleFor: "2099-01-01T00:00:00.000Z" }], { id: "900" }, { text: "hi", scheduleFor: "2099-01-01" }],
  ["POST", "/upload", "/upload", "tweet.upload", [{ bytes: [1, 2] }], { mediaId: "900" }, { base64: "data:image/png;base64,AQI=" }],
  ["POST", "/media/8/metadata", "/media/:id/metadata", "tweet.setMediaMetadata", ["8", { altText: "A" }], OK, { altText: "A" }],
  ...Object.entries(tweetActions).map(([k, fn]): Row => ["POST", `/${k}/6`, `/${k}/:id`, `tweet.${fn}`, ["6"], OK]),

  ["GET", "/dm/inbox?cursor=C", "/dm/inbox", "dm.inbox", ["C"], { from: "dm.inbox" }],
  ["GET", "/dm/conversation/1-2?cursor=C", "/dm/conversation/:id", "dm.conversation", ["1-2", "C"], { from: "dm.conversation" }],
  ["DELETE", "/dm/conversation/1-2", "/dm/conversation/:id", "dm.deleteConversation", ["1-2"], OK],

  ["GET", "/list/7", "/list/:id", "list.details", ["7"], { from: "list.details" }],
  ["GET", `/list/7/members${PAGE}`, "/list/:id/members", "list.members", ["7", 7, "C"], LIST],
  ["GET", `/list/7/tweets${PAGE}`, "/list/:id/tweets", "list.tweets", ["7", 7, "C"], LIST],
  ["POST", "/list", "/list", "list.create", [{ name: "L", isPrivate: true }], { id: "900" }, { name: "L", private: true }],
  ["PATCH", "/list/7", "/list/:id", "list.update", ["7", { name: "M" }], { from: "list.update" }, { name: "M" }],
  ["DELETE", "/list/7", "/list/:id", "list.delete", ["7"], OK],
  ["POST", "/list/7/members/5", "/list/:id/members/:id", "list.addMember", ["7", "5"], OK],
  ["DELETE", "/list/7/members/5", "/list/:id/members/:id", "list.removeMember", ["7", "5"], OK],
  ["POST", "/list/7/mute", "/list/:id/mute", "list.mute", ["7"], OK],
  ["POST", "/list/7/unmute", "/list/:id/unmute", "list.unmute", ["7"], OK],
];

test.each(ROWS)("%s %s", async (method, path, _label, call, args, answer, body) => {
  const res = await w.request(method, path, body);
  expect(res).toMatchObject({ status: 200, json: answer });
  // JSON turns a missing argument into null.
  const [made] = w.calls;
  expect(w.calls).toHaveLength(1);
  expect({ ...made, args: made.args.filter((a) => a !== null) }).toEqual({ call, as: "11", args });
});

test("usage counts each route under its own label", async () => {
  const expected = [...new Set(ROWS.map(([method, , label]) => `${method} ${label}`))].sort();
  await vi.waitFor(async () => {
    const { routes } = (await w.request("GET", "/api/usage")).json;
    expect(routes.map((r: any) => r.route).sort()).toEqual(expected);
    expect(routes.every((r: any) => r.errors === 0)).toBe(true);
  });
});

test("the route list shown to callers names every route", async () => {
  const { routes } = (await w.request("GET", "/api")).json;
  const text = routes.join("\n");
  for (const [, , label] of ROWS) expect(text).toContain(label.split("/").filter((p) => p && p !== ":id").at(-1));
});

test("usernames are looked up where X wants an id", async () => {
  await w.request("GET", "/user/bob/timeline");
  expect(w.calls.map((c) => [c.call, c.args[0]])).toEqual([["user.details", "bob"], ["user.timeline", "42"]]);
  w.state.reply = () => ({});
  expect(await w.request("GET", "/user/nobody/timeline")).toMatchObject({ status: 404, json: { error: "user not found: nobody" } });
});

test("count defaults to 20 and stops at 100", async () => {
  await w.request("GET", "/likes");
  await w.request("GET", "/likes?count=500");
  expect(w.calls.map((c) => c.args[0])).toEqual([20, 100]);
});

describe("refused before reaching X", () => {
  test.each([
    ["GET", "/users/search", undefined, 400, "q required"],
    ["GET", "/search", undefined, 400, "q, from, to, mentions or hashtags required"],
    ["POST", "/post", {}, 400, "text required"],
    ["POST", "/post", "not json", 400, "text required"],
    ["POST", "/schedule", { text: "a" }, 400, "text and scheduleFor required"],
    ["POST", "/upload", {}, 400, "base64 required"],
    ["POST", "/upload", { base64: "%" }, 400, "base64 is not valid base64"],
    ["POST", "/list", {}, 400, "name required"],
    ["GET", "/tweet/1", undefined, 400, "post id must be a number"],
    ["GET", "/nope", undefined, 404, "not found; see GET /api for the routes"],
    ["PUT", "/list/7", undefined, 404, "not found; see GET /api for the routes"],
    ["POST", "/follow/bob", undefined, 404, "not found; see GET /api for the routes"],
  ])("%s %s %j", async (method, path, body, status, error) => {
    expect(await w.request(method, path, body)).toMatchObject({ status, json: { error } });
    expect(w.calls).toEqual([]);
  });
});

describe("home feed", () => {
  test("hands out the rest of X's page before asking again", async () => {
    w.state.reply = () => ({ result: { list: [1, 2, 3, 4, 5], next: "NEXT" } });
    const first = (await w.request("GET", "/home/followed?count=2")).json;
    const second = (await w.request("GET", `/home/followed?count=2&cursor=${first.next}`)).json;
    const third = (await w.request("GET", `/home/followed?count=2&cursor=${second.next}`)).json;
    expect([first.list, second.list, third]).toEqual([[1, 2], [3, 4], { list: [5], next: "NEXT" }]);
    expect(w.calls).toHaveLength(1);
    // The cursor belongs to this feed only.
    expect((await w.request("GET", `/home/recommended?cursor=${first.next}`)).status).toBe(410);
  });
});

describe("errors from X", () => {
  const fail = (error: { status?: number; details?: { code: number }[] }) => {
    w.state.reply = () => ({ error: { message: "from X", ...error } });
  };
  const status = async () => (await w.request("GET", "/api/accounts")).json.accounts[0].status;

  test("rejected tokens mark the account, a working call clears it", async () => {
    fail({ status: 401 });
    const res = await w.request("GET", "/likes");
    expect(res.status).toBe(502);
    expect(res.json.error).toBe('account "one": X rejected this account\'s tokens. Replace them with new ones.');
    await vi.waitFor(async () => expect(await status()).toBe("failed"));
    w.state.reply = defaultReply;
    await w.request("GET", "/likes");
    await vi.waitFor(async () => expect(await status()).toBe("ok"));
  });

  test("rate limits and other errors leave the account alone", async () => {
    fail({ status: 429 });
    expect(await w.request("GET", "/likes")).toMatchObject({ status: 429, json: { error: 'account "one": X rate limit reached; try again later' } });
    fail({ status: 500 });
    expect(await w.request("GET", "/likes")).toMatchObject({ status: 502, json: { error: "from X" } });
    expect(await status()).toBe("ok");
  });

  test("a post falls back to FxEmbed", async () => {
    fail({ status: 429 });
    w.state.fxembed = (url) => ({
      type: "status", id: url.pathname.split("/").at(-1), url: "u", text: "copy", created_timestamp: 0, lang: "en",
      author: { id: "1", screen_name: "a", name: "A", followers: 0, following: 0, likes: 0, statuses: 0, joined: "2020-01-01", avatar_url: "" },
    });
    expect(await w.request("GET", "/tweet/99")).toMatchObject({ status: 200, json: { id: "99", fullText: "copy", source: "fxembed" } });
  });
});
