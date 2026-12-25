// Pure logic, and the parts that depend on how rettiwt-api works inside.
import axios, { type AxiosInstance } from "axios";
import { Rettiwt } from "rettiwt-api";
import { describe, expect, test } from "vitest";
import { normalizeApiKey, readApiKey } from "../src/accounts/cookies.js";
import type { Env } from "../src/shared/env.js";
import { sessionProblem } from "../src/shared/errors.js";
import { ownProfile } from "../src/x/client.js";
import { readPost } from "../src/x/fxembed.js";
import { createPost, schedulePost, searchFilter } from "../src/x/posts.js";

const API_KEY = btoa("auth_token=a=1;ct0=b;twid=u%3D12;");

describe("cookies", () => {
  test.each(["12", "u=12", "u%3D12", '"u=12"', " u%3d12 "])("twid %j", (twid) => {
    expect(normalizeApiKey({ auth_token: "a=1", ct0: "b", twid })).toBe(API_KEY);
  });
  test("from a cookie string or base64", () => {
    expect(normalizeApiKey({ api_key: "lang=ar; auth_token=a=1; ct0=b; twid=u%3D12" })).toBe(API_KEY);
    expect(normalizeApiKey({ api_key: API_KEY })).toBe(API_KEY);
    expect(readApiKey(API_KEY)).toEqual({ auth_token: "a=1", ct0: "b", twid: "u%3D12" });
    expect(readApiKey("%")).toEqual({});
  });
  test("what is missing or wrong is named", () => {
    expect(() => normalizeApiKey({})).toThrow("provide auth_token + ct0 + twid, or api_key");
    expect(() => normalizeApiKey({ auth_token: "a" })).toThrow("missing X cookie(s): ct0, twid");
    expect(() => normalizeApiKey({ auth_token: "a", ct0: "b", twid: "x" })).toThrow("invalid twid");
    expect(() => normalizeApiKey({ api_key: "%" })).toThrow("neither a cookie string nor valid base64");
  });
});

test("sessionProblem", () => {
  const code = (c: number) => sessionProblem({ details: [{ code: c }] });
  expect(code(326)).toMatch(/locked/);
  expect(code(64)).toMatch(/suspended/);
  for (const c of [32, 89, 353]) expect(code(c)).toMatch(/rejected/);
  expect(sessionProblem({ status: 401 })).toMatch(/rejected/);
  expect([code(1), sessionProblem({ status: 500 }), sessionProblem(null)]).toEqual([undefined, undefined, undefined]);
});

test("searchFilter", () => {
  expect(searchFilter({ q: " a  b ", mentions: "@x, y,", hashtags: "#h", until: "2026-01-02", min_likes: "3", top: "1", links: "0" })).toMatchObject({
    includeWords: ["a", "b"], mentions: ["x", "y"], hashtags: ["h"], endDate: new Date("2026-01-02"), minLikes: 3, top: true, onlyLinks: undefined,
  });
  expect(() => searchFilter({ q: "a", since: "soon" })).toThrow("since is not a valid date");
  expect(() => searchFilter({ q: " ", min_likes: 1 })).toThrow("required");
});

/** A Rettiwt whose HTTP client answers with `data` and keeps what was sent. */
function fakeX(path: string, data: unknown, id?: string) {
  const sent: any[] = [];
  const instance: AxiosInstance = axios.create({
    adapter: async (config) => { sent.push(JSON.parse(config.data)); return { data, status: 200, statusText: "", headers: {}, config }; },
  });
  const publish = async () => { await instance.post(`https://x.test/${path}`, { variables: { text: "t" } }); return id; };
  return { sent, r: { user: { config: { instance } }, tweet: { post: publish, schedule: publish, details: async (q: string) => q === "4" ? { url: "https://x.com/a/status/4" } : undefined } } as unknown as Rettiwt };
}

describe("posting", () => {
  const long = "x".repeat(281);

  test("long posts keep their reply and quote", async () => {
    const x = fakeX("graphql/CreateNoteTweet", {}, "900");
    expect(await createPost(x.r, { text: long, replyTo: "3", quote: "4" })).toBe("900");
    expect(x.sent[0].variables).toEqual({ text: "t", reply: { in_reply_to_tweet_id: "3", exclude_reply_user_ids: [] }, attachment_url: "https://x.com/i/status/4" });
  });

  test("X's refusal is raised with its reason, even with status 200", async () => {
    const refused = { errors: [{ code: 186, message: "too long" }] };
    await expect(createPost(fakeX("CreateNoteTweet", refused).r, { text: long })).rejects.toThrow("X did not accept the post: too long (posts over 280 characters need X Premium)");
    await expect(createPost(fakeX("CreateTweet", {}).r, { text: "a" })).rejects.toThrow("no reason given");
  });

  test("scheduling refuses what X would drop", async () => {
    const { r } = fakeX("Schedule", {}, "900");
    const at = { scheduleFor: "2099-01-01" };
    expect(await schedulePost(r, { text: "a", scheduleDate: "2099-01-01" })).toBe("900");
    expect(await schedulePost(r, { text: "a".repeat(256), quote: "4", ...at })).toBe("900");
    await expect(schedulePost(r, { text: "a".repeat(257), quote: "4", ...at })).rejects.toThrow("at most 256");
    await expect(schedulePost(r, { text: "a", quote: "5", ...at })).rejects.toThrow("post to quote not found: 5");
    await expect(schedulePost(r, { text: "a", replyTo: "3", ...at })).rejects.toThrow("replies cannot be scheduled");
    for (const scheduleFor of ["2020-01-01", "soon"]) await expect(schedulePost(r, { text: "a", scheduleFor })).rejects.toThrow("in the future");
  });
});

describe("readPost", () => {
  const read = (env: object, id: string, translate?: string, found?: object) => readPost(env as Env, id, translate, async () => found as any);
  test("refuses bad input", async () => {
    await expect(read({}, "1")).rejects.toThrow("must be a number");
    await expect(read({ FXEMBED_API: "x" }, "99", "arabic!")).rejects.toThrow("language code");
    await expect(read({}, "99", "ar")).rejects.toThrow("translation is off");
  });
  test("a post X does not have is not looked up elsewhere", async () => {
    await expect(read({ FXEMBED_API: "http://unused.invalid" }, "99")).rejects.toMatchObject({ status: 404 });
  });
});

// x/client.ts reads a protected field of rettiwt-api. If this fails after an
// update of the library, that file needs to change with it.
test("rettiwt-api still keeps its HTTP client and user id where we read them", async () => {
  const r = new Rettiwt({ apiKey: API_KEY }) as any;
  expect(r.user.config.instance.interceptors.request.use).toBeTypeOf("function");
  expect(r.user.config.userId).toBe("12");
  r.user.details = async (name?: string) => { if (!name) throw new Error("by id"); return { id: name === "me" ? "12" : "13" }; };
  expect(await ownProfile(r, "me")).toEqual({ id: "12" });
  await expect(ownProfile(r, "taken")).rejects.toThrow("by id");
});
