// Runs the bundled worker in Miniflare. Nothing reaches the network: calls to
// rettiwt, FxEmbed and the mail service are answered here, everything else fails.
import { readdirSync, readFileSync } from "node:fs";
import { convertV4MiniflareOptions, Miniflare, Request, Response } from "miniflare";

export const MASTER = "master-token";
export const ORIGIN = "https://worker.test";

export interface Call {
  call: string;
  /** X user id of the account that made the call. */
  as: string;
  args: any[];
}
type Reply = { result?: unknown; error?: { message: string; status?: number; details?: { code: number }[] } };

const LISTS =
  /^(user\.(affiliates|followers|following|highlights|media|replies|subscriptions|timeline|search|suggestions|recommended|followed|bookmarks|bookmarkFolders|bookmarkFolderTweets|likes|lists)|tweet\.(replies|search|likers|retweeters)|list\.(members|tweets))$/;

export function defaultReply({ call, as, args }: Call): Reply {
  if (LISTS.test(call)) return { result: { list: [{ id: "1" }], next: "NEXT" } };
  if (call === "user.details") return { result: { id: args[0] ? "42" : as, userName: args[0] ?? `user${as}` } };
  if (call === "tweet.details") return { result: { id: args[0], fullText: "hi", url: `https://x.com/a/status/${args[0]}` } };
  if (/^(tweet\.(post|schedule|upload)|list\.create)$/.test(call)) return { result: "900" };
  if (/details|history|about|inbox|conversation$|update$/.test(call)) return { result: { from: call } };
  return { result: true };
}

export interface Options {
  bindings?: Record<string, string>;
  /** Value of the old `accounts` key in KV. */
  kv?: string;
  /** Keeps the Store in this directory, to restart the worker on it. */
  persist?: string;
  real?: boolean;
}

export async function startWorker({ bindings, kv, persist, real }: Options = {}) {
  const dir = `dist/test-${real ? "real" : "fake"}`;
  const calls: Call[] = [];
  const state = { reply: defaultReply, fxembed: (_url: URL): unknown => null };
  const mails: { to: string; text: string }[] = [];
  const worker = {
    name: "rettiwt",
    modules: readdirSync(dir).filter((f) => /\.(js|html)$/.test(f)).sort((a) => (a === "index.js" ? -1 : 1)).map((path) => ({
      type: path.endsWith(".js") ? "ESModule" as const : "Text" as const,
      path,
      contents: readFileSync(`${dir}/${path}`, "utf8"),
    })),
    modulesRoot: ".",
    compatibilityDate: "2025-01-01",
    compatibilityFlags: ["nodejs_compat"],
    bindings: { RETTIWT_API: MASTER, FXEMBED_API: "https://fxembed.test", ...bindings },
    kvNamespaces: ["ACCOUNTS"],
    durableObjects: { STORE: { className: "Store", useSQLite: true } },
    serviceBindings: { EMAIL: "mail" },
    outboundService: async (req: Request) => {
      const url = new URL(req.url);
      if (url.hostname === "rettiwt.test") {
        const call = (await req.json()) as Call;
        calls.push(call);
        return Response.json(state.reply(call));
      }
      if (url.hostname === "mail.test") {
        mails.push((await req.json()) as (typeof mails)[number]);
        return new Response();
      }
      const status = url.hostname === "fxembed.test" ? state.fxembed(url) : null;
      return Response.json({ status }, { status: status ? 200 : 500 });
    },
  };
  const mail = {
    name: "mail",
    modules: true,
    compatibilityDate: "2025-01-01",
    script: `import { WorkerEntrypoint } from "cloudflare:workers";
      export default class extends WorkerEntrypoint {
        async send(m) { await fetch("https://mail.test/", { method: "POST", body: JSON.stringify(m) }); }
      }`,
    outboundService: worker.outboundService,
  };
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [worker, mail],
    ...(persist ? { resourcePersistencePath: persist } : {}),
  } as any));
  if (kv !== undefined) await (await mf.getKVNamespace("ACCOUNTS")).put("accounts", kv);

  /** One request, by default with the master token; a string body is sent as it is. */
  const request = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await mf.dispatchFetch(ORIGIN + path, {
      method,
      redirect: "manual",
      headers: { authorization: `Bearer ${MASTER}`, ...headers },
      body: body === undefined || typeof body === "string" ? (body as string | undefined) : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, headers: res.headers, text, json };
  };

  const addAccount = async (name: string, twid: string) =>
    (await request("POST", "/api/accounts", { name, auth_token: `auth-${twid}`, ct0: `csrf-${twid}`, twid })).json.account;

  return {
    calls,
    mails,
    state,
    request,
    addAccount,
    stop: () => mf.dispose(),
  };
}

export type TestWorker = Awaited<ReturnType<typeof startWorker>>;
