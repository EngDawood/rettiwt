// Management API: accounts, API keys, and which accounts a key reaches.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MASTER, startWorker, type TestWorker } from "./worker.js";

let w: TestWorker;
beforeEach(async () => { w = await startWorker({ bindings: { ENCRYPTION_KEY: "k", RETTIWT_API_KEY_WORK: btoa("auth_token=s;ct0=s;twid=u%3D77;") } }); });
afterEach(() => w.stop());

const bearer = (token: string, more = {}) => ({ authorization: `Bearer ${token}`, ...more });
const keys = async () => (await w.request("GET", "/api/keys")).json.keys;
const tokenOf = async (id: string) => (await w.request("GET", `/api/keys/${id}/token`)).json.token;

describe("accounts", () => {
  test("a new account is tested, gets a key, and never shows its cookies", async () => {
    const res = await w.request("POST", "/api/accounts", { auth_token: "a", ct0: "b", twid: "11" });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.json).toMatchObject({ account: { name: "user11", username: "user11", status: "ok" }, fetchError: null });
    expect(res.text).not.toContain("apiKey");
    expect(await keys()).toMatchObject([{ name: "user11", accountIds: [res.json.account.id], enabled: true }]);
    const tokens = await w.request("GET", `/api/accounts/${res.json.account.id}/tokens`);
    expect(tokens.json).toMatchObject({ auth_token: "a", ct0: "b", twid: "u%3D11" });
  });

  test("the same X user or name is refused", async () => {
    await w.addAccount("one", "11");
    expect(await w.request("POST", "/api/accounts", { auth_token: "a", ct0: "b", twid: "11" })).toMatchObject({ status: 409 });
    expect(await w.request("POST", "/api/accounts", { name: "ONE", auth_token: "a", ct0: "b", twid: "12" })).toMatchObject({ status: 409 });
    expect(await w.request("POST", "/api/accounts", { auth_token: "a" })).toMatchObject({ status: 400 });
  });

  test("new tokens replace the old ones, for the same X user only", async () => {
    const { id } = await w.addAccount("one", "11");
    const path = `/api/accounts/${id}`;
    expect((await w.request("PATCH", path, { auth_token: "new", ct0: "new", twid: "11" })).status).toBe(200);
    expect((await w.request("GET", `${path}/tokens`)).json).toMatchObject({ auth_token: "new", ct0: "new" });
    expect(await w.request("PATCH", path, { auth_token: "x", ct0: "x", twid: "12" })).toMatchObject({ status: 409 });
  });

  test("incomplete tokens are refused, not ignored", async () => {
    const { id } = await w.addAccount("one", "11");
    const path = `/api/accounts/${id}`;
    const incomplete = [{ ct0: "new" }, { twid: "11" }, { ct0: "new", twid: "11" }, { auth_token: "" }, { api_key: "" }];
    for (const body of incomplete) {
      expect(await w.request("PATCH", path, body)).toMatchObject({ status: 400, json: { error: "provide auth_token + ct0 + twid, or api_key" } });
    }
    expect(await w.request("PATCH", path, { auth_token: "new" })).toMatchObject({ status: 400, json: { error: expect.stringContaining("missing X cookie(s): ct0, twid") } });
    // What the dashboard sends when its token form is empty.
    expect(await w.request("PATCH", path, {})).toMatchObject({ status: 400, json: { error: expect.stringContaining("nothing to change") } });
    expect((await w.request("GET", `${path}/tokens`)).json).toMatchObject({ auth_token: "auth-11", ct0: "csrf-11" });
  });

  test("rename, disable, test, delete", async () => {
    const { id } = await w.addAccount("one", "11");
    const path = `/api/accounts/${id}`;
    expect((await w.request("PATCH", path, { name: "two", enabled: false })).json.account).toMatchObject({ name: "two", enabled: false });
    expect(await w.request("PATCH", path, { name: " " })).toMatchObject({ status: 400, json: { error: "name cannot be empty" } });
    expect(await w.request("GET", "/me", undefined, { "x-account": "two" })).toMatchObject({ status: 403 });
    w.state.reply = () => ({ error: { message: "no", status: 401 } });
    expect((await w.request("POST", `${path}/test`)).json).toMatchObject({ status: "failed" });
    expect((await w.request("GET", path)).json.account.status).toBe("failed");
    expect((await w.request("DELETE", path)).json).toEqual({ ok: true });
    expect(await w.request("GET", path)).toMatchObject({ status: 404, json: { error: "account not found" } });
  });

  test("deleting an account removes the keys that had only it", async () => {
    const one = await w.addAccount("one", "11");
    const two = await w.addAccount("two", "12");
    await w.request("POST", "/api/keys", { name: "both", accountIds: [one.id, two.id] });
    await w.request("DELETE", `/api/accounts/${one.id}`);
    expect((await keys()).map((k: any) => [k.name, k.accountIds])).toEqual([["two", [two.id]], ["both", [two.id]]]);
  });
});

describe("API keys", () => {
  test("a key reaches its own accounts, in its own order, and nothing else", async () => {
    const [one, two, three] = [await w.addAccount("one", "11"), await w.addAccount("two", "12"), await w.addAccount("three", "13")];
    const { key } = (await w.request("POST", "/api/keys", { name: "k", accountIds: [two.id, one.id] })).json;
    const token = await tokenOf(key.id);
    expect(token).toMatch(/^rtw_[\w-]{43}$/);
    // Shown in full when created, masked in the list.
    expect(key.token).toBe(token);
    expect((await keys()).at(-1).token).toBe(`${token.slice(0, 8)}…${token.slice(-4)}`);

    const as = async (headers = {}) => (await w.request("GET", "/me", undefined, bearer(token, headers))).json;
    expect((await w.request("GET", "/accounts", undefined, bearer(token))).json.accounts.map((a: any) => a.name)).toEqual(["two", "one"]);
    expect((await as()).id).toBe("12");
    expect((await as({ "x-account": "ONE" })).id).toBe("11");
    expect((await as({ "x-account": one.id })).id).toBe("11");
    for (const other of ["three", three.id, "work", "default"]) {
      expect((await as({ "x-account": other })).error).toBe(`this API key has no account "${other}"`);
    }
    expect((await w.request("GET", "/api/accounts", undefined, bearer(token))).status).toBe(401);
    expect((await w.request("GET", "/me", undefined, bearer("rtw_wrong"))).status).toBe(401);
  });

  test("disable, regenerate, delete", async () => {
    await w.addAccount("one", "11");
    const [{ id }] = await keys();
    const old = await tokenOf(id);
    const status = async (token: string) => (await w.request("GET", "/me", undefined, bearer(token))).status;
    expect(await status(old)).toBe(200);
    await w.request("PATCH", `/api/keys/${id}`, { enabled: false });
    expect(await status(old)).toBe(401);
    await w.request("PATCH", `/api/keys/${id}`, { enabled: true });
    const fresh = (await w.request("POST", `/api/keys/${id}/regenerate`)).json.key.token;
    expect([await status(old), await status(fresh)]).toEqual([401, 200]);
    expect((await w.request("DELETE", `/api/keys/${id}`)).json).toEqual({ ok: true });
    expect(await status(fresh)).toBe(401);
    expect(await w.request("DELETE", `/api/keys/${id}`)).toMatchObject({ status: 404 });
  });

  test("a key needs a name and existing accounts", async () => {
    expect(await w.request("POST", "/api/keys", { accountIds: ["x"] })).toMatchObject({ status: 400 });
    expect(await w.request("POST", "/api/keys", { name: "k" })).toMatchObject({ status: 400 });
    expect(await w.request("POST", "/api/keys", { name: "k", accountIds: ["x"] })).toMatchObject({ status: 404 });
  });

  test("usage is counted by key and account", async () => {
    const { id } = await w.addAccount("one", "11");
    const [key] = await keys();
    await w.request("GET", "/likes", undefined, bearer(await tokenOf(key.id)));
    await w.request("GET", "/lists");
    await vi.waitFor(async () => {
      const routes = async (q: string) => (await w.request("GET", `/api/usage?days=7&${q}`)).json.routes.map((r: any) => r.route);
      expect(await routes(`key=${key.id}`)).toEqual(["GET /likes"]);
      expect(await routes("key=master")).toEqual(["GET /lists"]);
      expect(await routes(`account=${id}`)).toEqual(["GET /likes", "GET /lists"]);
    });
    expect((await w.request("GET", "/api/usage?days=7")).json.days).toHaveLength(7);
  });
});

describe("choosing the account with the master token", () => {
  const me = async (account?: string) => (await w.request("GET", "/me", undefined, account ? { "x-account": account } : {})).json;

  test("stored accounts by name, username or id; secrets by name", async () => {
    expect((await me()).id).toBe("guest");
    await w.addAccount("one", "11");
    await w.addAccount("two", "12");
    expect([(await me()).id, (await me("two")).id, (await me("USER12")).id, (await me("work")).id]).toEqual(["11", "12", "12", "77"]);
    expect((await me("nobody")).error).toBe("unknown account: nobody");
  });

  test("the token is also read from x-api-key, but from the URL only for MCP", async () => {
    expect((await w.request("GET", "/accounts", undefined, { authorization: "", "x-api-key": MASTER })).status).toBe(200);
    expect((await w.request("GET", `/accounts?token=${MASTER}`, undefined, { authorization: "" })).status).toBe(401);
    expect((await w.request("POST", `/mcp?token=${MASTER}`, {}, { authorization: "" })).status).not.toBe(401);
  });
});
