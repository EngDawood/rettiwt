// The bundle that is deployed, with the real rettiwt-api: does it start and answer?
import { expect, test } from "vitest";
import { startWorker } from "./worker.js";

test("the real bundle starts, and reports X being unreachable as an error", async () => {
  const w = await startWorker({ real: true });
  try {
    expect((await w.request("GET", "/api")).status).toBe(200);
    const added = await w.request("POST", "/api/accounts", { name: "one", auth_token: "a", ct0: "b", twid: "11" });
    expect(added).toMatchObject({ status: 201, json: { account: { name: "one", status: "unknown" } } });
    expect((await w.request("GET", "/me")).status).toBe(502);
  } finally {
    await w.stop();
  }
});
