import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { defaultReply, startWorker, type TestWorker } from "./worker.js";

let w: TestWorker;
beforeAll(async () => {
  w = await startWorker();
  await w.addAccount("one", "11");
});
afterAll(() => w.stop());
beforeEach(() => { w.calls.length = 0; w.state.reply = defaultReply; });

const rpc = async (method: string, params = {}) =>
  (await w.request("POST", "/mcp", { jsonrpc: "2.0", id: 1, method, params }, { accept: "application/json, text/event-stream", "content-type": "application/json" })).json.result;
const call = async (name: string, args = {}) => {
  const { content, isError } = await rpc("tools/call", { name, arguments: args });
  return { isError, text: content[0].text as string };
};

// Clients and plugins/rettiwt-guide rely on names, descriptions, order and hints.
test("the tool list is unchanged", async () => {
  await expect(JSON.stringify((await rpc("tools/list")).tools, null, 2)).toMatchFileSnapshot("mcp-tools.json");
});

test.each([
  ["x_me", {}, "user.details", []],
  ["x_user", { username: "bob" }, "user.details", ["bob"]],
  ["x_search", { query: "a b", from: "ann", min_likes: 3, count: 5 }, "tweet.search", [{ includeWords: ["a", "b"], fromUsers: ["ann"], minLikes: 3 }, 5]],
  ["x_post_details", { tweet_id: "99" }, "tweet.details", ["99"]],
  ["x_post_replies", { tweet_id: "99", cursor: "C" }, "tweet.replies", ["99", "C"]],
  ["x_home_recommended", {}, "user.recommended", []],
  ["x_home_followed", { cursor: "C" }, "user.followed", ["C"]],
  ["x_timeline", { user_id: "5" }, "user.timeline", ["5", 20]],
  ["x_followers", { user_id: "5", count: 3 }, "user.followers", ["5", 3]],
  ["x_following", { user_id: "5" }, "user.following", ["5", 20]],
  ["x_bookmarks", {}, "user.bookmarks", [20]],
  ["x_dm_inbox", {}, "dm.inbox", []],
  ["x_post", { text: "hi", reply_to: "3", quote: "4" }, "tweet.post", [{ text: "hi", replyTo: "3", quote: "4" }]],
  ["x_schedule_post", { text: "hi", schedule_for: "2099-01-01" }, "tweet.schedule", [{ text: "hi", scheduleFor: "2099-01-01T00:00:00.000Z" }]],
  ["x_delete_post", { tweet_id: "9" }, "tweet.unpost", ["9"]],
  ["x_like", { tweet_id: "9" }, "tweet.like", ["9"]],
  ["x_unlike", { tweet_id: "9" }, "tweet.unlike", ["9"]],
  ["x_retweet", { tweet_id: "9" }, "tweet.retweet", ["9"]],
  ["x_unretweet", { tweet_id: "9" }, "tweet.unretweet", ["9"]],
  ["x_bookmark", { tweet_id: "9" }, "tweet.bookmark", ["9"]],
  ["x_follow", { user_id: "5" }, "user.follow", ["5"]],
  ["x_unfollow", { user_id: "5" }, "user.unfollow", ["5"]],
])("%s", async (tool, args, method, passed) => {
  expect((await call(tool, args)).isError).toBeUndefined();
  expect(w.calls.map((c) => ({ call: c.call, args: c.args.filter((a) => a !== null) }))).toEqual([{ call: method, args: passed }]);
  await vi.waitFor(async () => {
    const { routes } = (await w.request("GET", "/api/usage")).json;
    expect(routes.map((r: any) => r.route)).toContain(`mcp ${tool}`);
  });
});

test("x_accounts_list shows accounts without their cookies", async () => {
  const { text } = await call("x_accounts_list");
  expect(JSON.parse(text)).toMatchObject({ accounts: [{ name: "one" }], env: [] });
  expect(text).not.toContain("apiKey");
});

test("errors come back as tool errors", async () => {
  expect(await call("x_me", { account: "nobody" })).toEqual({ isError: true, text: "unknown account: nobody" });
});
