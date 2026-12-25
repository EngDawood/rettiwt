// Bundles the worker before the tests, as Wrangler does for a deploy: once with
// the real rettiwt-api and once with the stand-in.
import { execFileSync } from "node:child_process";

export default function setup() {
  const build = (outdir: string, ...args: string[]) =>
    execFileSync("npx", ["wrangler", "deploy", "--dry-run", "--outdir", outdir, ...args], {
      env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
      stdio: "pipe", // on failure the error shows what Wrangler said
    });
  build("dist/test-real");
  build("dist/test-fake", "--alias", "rettiwt-api:./test/fake-rettiwt.js");
}
