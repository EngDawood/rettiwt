// Dashboard login, its page, and what is kept in the Store.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { MASTER, ORIGIN, type Options, startWorker, type TestWorker } from "./worker.js";

const running: TestWorker[] = [];
const start = async (options?: Options) => {
  const w = await startWorker(options);
  running.push(w);
  return w;
};
afterEach(async () => { await Promise.all(running.splice(0).map((w) => w.stop())); });

const EMAIL = { ADMIN_EMAIL: "Boss@Example.com" };
const BROWSER = { authorization: "", origin: ORIGIN };
const cookieOf = (res: { headers: { get(n: string): string | null } }) => res.headers.get("set-cookie")!.split(";")[0];

describe("login by email", () => {
  const ask = (w: TestWorker) => w.request("POST", "/auth/email", undefined, BROWSER);
  const lastCode = (w: TestWorker) => w.mails.at(-1)!.text.match(/code is (\d{8})/)![1];
  const verify = (w: TestWorker, id: string, code: string) => w.request("POST", "/auth/verify", { id, code }, BROWSER);

  test("a code logs in once, and logging out ends the session", async () => {
    const w = await start({ bindings: EMAIL });
    const { id } = (await ask(w)).json;
    expect(w.mails[0].to).toBe("boss@example.com");
    const login = await verify(w, id, lastCode(w));
    expect(login.status).toBe(200);
    expect(login.headers.get("set-cookie")).toMatch(/^__Host-rettiwt=[\w-]+; Path=\/; Max-Age=604800; HttpOnly; Secure; SameSite=Strict$/);
    expect((await verify(w, id, lastCode(w))).status).toBe(401);

    const cookie = { ...BROWSER, cookie: cookieOf(login) };
    expect((await w.request("GET", "/api/accounts", undefined, cookie)).status).toBe(200);
    expect((await w.request("GET", "/auth/session", undefined, cookie)).json).toEqual({ loggedIn: true, email: "b•••@example.com", tokenName: "RETTIWT_API" });
    // Changes need the page's own origin; X routes never take a session.
    expect((await w.request("POST", "/api/keys", {}, { ...cookie, origin: "https://evil.test" })).status).toBe(401);
    expect((await w.request("GET", "/accounts", undefined, cookie)).status).toBe(401);
    expect((await w.request("POST", "/auth/logout", undefined, cookie)).status).toBe(200);
    expect((await w.request("GET", "/api/accounts", undefined, cookie)).status).toBe(401);
  });

  test("five wrong codes spend it, and few can be requested", async () => {
    const w = await start({ bindings: EMAIL });
    const { id } = (await ask(w)).json;
    const code = lastCode(w);
    const wrong = code === "00000000" ? "11111111" : "00000000";
    for (let i = 0; i < 5; i++) expect((await verify(w, id, wrong)).status).toBe(401);
    expect((await verify(w, id, code)).status).toBe(401);
    expect([(await ask(w)).status, (await ask(w)).status, (await ask(w)).status]).toEqual([200, 200, 429]);
  });

  test("other sites and missing settings are refused", async () => {
    const w = await start();
    expect((await ask(w)).status).toBe(501);
    expect((await w.request("POST", "/auth/token", { token: MASTER }, { authorization: "", origin: "https://evil.test" })).status).toBe(403);
    expect((await w.request("GET", "/auth/nope")).status).toBe(404);
  });
});

test("login by token", async () => {
  const w = await start({ bindings: EMAIL });
  expect((await w.request("POST", "/auth/token", { token: "wrong" }, BROWSER)).status).toBe(401);
  const login = await w.request("POST", "/auth/token", { token: ` ${MASTER} ` }, BROWSER);
  expect((await w.request("GET", "/api/accounts", undefined, { ...BROWSER, cookie: cookieOf(login) })).status).toBe(200);
});

test("WORKER_TOKEN opens the dashboard only while there is no email login", async () => {
  const token = { authorization: "Bearer old" };
  const without = await start({ bindings: { WORKER_TOKEN: "old" } });
  expect((await without.request("GET", "/api/accounts", undefined, token)).status).toBe(200);
  const withEmail = await start({ bindings: { WORKER_TOKEN: "old", ...EMAIL } });
  expect((await withEmail.request("GET", "/api/accounts", undefined, token)).status).toBe(401);
});

test("/ leads to the dashboard, /api describes the worker", async () => {
  const w = await start();
  const root = await w.request("GET", "/", undefined, { authorization: "" });
  expect([root.status, root.headers.get("location")]).toEqual([302, `${ORIGIN}/dashboard`]);
  expect((await w.request("GET", "/api", undefined, { authorization: "" })).json).toMatchObject({ ok: true, service: "rettiwt" });
});

describe("stored secrets", () => {
  const API_KEY = btoa("auth_token=a;ct0=b;twid=u%3D77;");
  // API_KEY as sealed with ENCRYPTION_KEY "golden" by the first version that encrypted.
  // Never replace this value: if the test fails, saved accounts have become unreadable.
  const SEALED = "enc:v1:AAdif8evl0GtBF3n.wmR2sMw0QXGDgI8lYe66avgQofTqbCPyxCFxxdz+1vSsIi2cUWkXlGmn8pbQnbr/nSKoV0mR94u2dtUX";
  const kv = (apiKey: string) => JSON.stringify([{ id: "a1", name: "old", apiKey }]);
  const tokens = async (w: TestWorker) => (await w.request("GET", "/api/accounts/a1/tokens")).json;

  test("what earlier versions sealed can still be read", async () => {
    const w = await start({ kv: kv(SEALED), bindings: { ENCRYPTION_KEY: "golden" } });
    expect(await tokens(w)).toEqual({ auth_token: "a", ct0: "b", twid: "u%3D77", api_key: API_KEY });
  });

  test("a wrong ENCRYPTION_KEY marks the account instead of failing", async () => {
    const w = await start({ kv: kv(SEALED), bindings: { ENCRYPTION_KEY: "other" } });
    const [account] = (await w.request("GET", "/api/accounts")).json.accounts;
    expect(account).toMatchObject({ name: "old", status: "failed", lastError: expect.stringContaining("cannot be decrypted") });
    expect((await w.request("GET", "/me")).status).toBe(502);
  });

  test("the KV import runs once, and a later ENCRYPTION_KEY seals what is there", async () => {
    const persist = mkdtempSync(join(tmpdir(), "rettiwt-test-"));
    try {
      const first = await startWorker({ persist, kv: kv(API_KEY) });
      expect((await tokens(first)).api_key).toBe(API_KEY);
      await first.stop();
      // Readable with the key...
      const second = await startWorker({ persist, kv: kv(API_KEY), bindings: { ENCRYPTION_KEY: "k" } });
      expect((await tokens(second)).api_key).toBe(API_KEY);
      await second.request("DELETE", "/api/accounts/a1");
      await second.addAccount("new", "12");
      await second.stop();
      // ...and not without it. The deleted account is not imported again.
      const third = await start({ persist, kv: kv(API_KEY) });
      expect((await third.request("GET", "/api/accounts")).json.accounts).toMatchObject([{ name: "new", status: "failed" }]);
    } finally {
      rmSync(persist, { recursive: true, force: true });
    }
  });
});
