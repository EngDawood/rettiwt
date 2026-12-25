// X accounts: cookie handling, choosing the account of a request, running calls.
// Accounts live in the Store (see store.ts). Accounts can also come from secrets:
// AUTH_TOKEN+CT0+TWID (main/default when present), RETTIWT_API_KEY and
// RETTIWT_API_KEY_<NAME>; only the master token can use those.
import { Rettiwt } from "rettiwt-api";
import type { Principal } from "./auth.js";
import type { Store, StoredAccount, UsageEvent } from "./store.js";

export interface Env {
  RETTIWT_API?: string;
  RETTIWT_API_KEY?: string;
  AUTH_TOKEN?: string;
  CT0?: string;
  TWID?: string;
  WORKER_TOKEN?: string;
  ADMIN_EMAIL?: string;
  LOGIN_FROM?: string;
  /** Encrypts X cookies and API keys in the Store. */
  ENCRYPTION_KEY?: string;
  ACCOUNTS?: KVNamespace;
  STORE: DurableObjectNamespace<Store>;
  EMAIL?: SendEmail;
  /** FxEmbed API used for translation and backup reads; off when not set. */
  FXEMBED_API?: string;
  [key: string]: unknown;
}

export const store = (env: Env) => env.STORE.getByName("main");

export class AccountError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Parse a cookie header string; values may themselves contain "=". */
export function parseCookies(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** Numeric user id from any form of twid: u%3D123, u=123, "u=123" or 123. */
function parseTwid(twid: string | undefined): string | undefined {
  return twid?.trim().match(/^"?(?:u(?:=|%3D))?(\d+)"?$/i)?.[1];
}

/**
 * Build a Rettiwt apiKey (base64 cookie string) from user input.
 * Rettiwt reads the user id from the twid cookie, so all three cookies are
 * required, and it only matches an unquoted twid when a ";" follows it.
 */
export function normalizeApiKey(input: {
  auth_token?: string;
  ct0?: string;
  twid?: string;
  api_key?: string;
}): string {
  let { auth_token, ct0, twid } = input;
  const key = input.api_key?.trim();
  if (!auth_token?.trim()) {
    if (!key) throw new AccountError("provide auth_token + ct0 + twid, or api_key");
    let raw = key;
    if (!key.includes("auth_token=")) {
      try {
        raw = atob(key);
      } catch {
        throw new AccountError("api_key is neither a cookie string nor valid base64");
      }
    }
    ({ auth_token, ct0, twid } = parseCookies(raw));
  }
  const auth = auth_token?.trim();
  const csrf = ct0?.trim();
  const missing = [!auth && "auth_token", !csrf && "ct0", !twid?.trim() && "twid"].filter(Boolean);
  if (missing.length) {
    throw new AccountError(
      `missing X cookie(s): ${missing.join(", ")}. Copy them from the browser dev tools (Application > Cookies > https://x.com)`
    );
  }
  const userId = parseTwid(twid);
  if (!userId) throw new AccountError("invalid twid: expected u%3D<user id> or the numeric user id");
  return btoa(`auth_token=${auth};ct0=${csrf};twid=u%3D${userId};`);
}

/** The cookies inside an apiKey, for showing them to the account's owner. */
export function readApiKey(apiKey: string): { auth_token?: string; ct0?: string; twid?: string } {
  try {
    const { auth_token, ct0, twid } = parseCookies(atob(apiKey));
    return { auth_token, ct0, twid };
  } catch {
    return {};
  }
}

/** Account as shown to API callers: never its cookies. */
export function publicAccount({ apiKey: _, ...account }: StoredAccount) {
  return account;
}

/** Env-configured accounts, names only (never values). */
export function envAccountNames(env: Env): { name: string; source: string }[] {
  const out: { name: string; source: string }[] = [];
  if (env.AUTH_TOKEN) out.push({ name: "main", source: "AUTH_TOKEN" });
  if (env.RETTIWT_API_KEY) out.push({ name: "default", source: "RETTIWT_API_KEY" });
  for (const k of Object.keys(env)) {
    const m = k.match(/^RETTIWT_API_KEY_(.+)$/);
    if (m && env[k]) out.push({ name: m[1].toLowerCase(), source: k });
  }
  return out;
}

/** Random 404s from X are retried, as rettiwt recommends; its default is not to. */
const createRettiwt = (apiKey?: string) => new Rettiwt({ apiKey, maxRetries: 3, timeout: 30_000 });

export interface Resolved {
  rettiwt: Rettiwt;
  label: string;
  /** Store id, or "env:<name>" / "guest". */
  accountId: string;
  username?: string | null;
  /** Set by a call that was answered without asking X, so it is not counted. */
  skippedX?: boolean;
}

function resolved(input: Parameters<typeof normalizeApiKey>[0], label: string, accountId: string): Resolved {
  try {
    return { rettiwt: createRettiwt(normalizeApiKey(input)), label, accountId };
  } catch (e) {
    if (e instanceof AccountError) throw new AccountError(`account "${label}": ${e.message}`, e.status);
    throw e;
  }
}

function fromStored(a: StoredAccount): Resolved {
  if (!a.apiKey) throw new AccountError(`account "${a.name}": ${a.lastError}`, 502);
  return { ...resolved({ api_key: a.apiKey }, a.name, a.id), username: a.username };
}

/** Stored accounts the caller may use; for an API key in its own order. */
export async function visibleAccounts(env: Env, principal: Principal): Promise<StoredAccount[]> {
  const all = await store(env).accounts();
  if (principal.kind === "admin") return all;
  return principal.accountIds.flatMap((id) => all.find((a) => a.id === id) ?? []);
}

/**
 * Resolution order:
 *  named: stored account by name, username or id -> env account as listed by envAccountNames
 *  default: AUTH_TOKEN+CT0+TWID -> RETTIWT_API_KEY -> first enabled stored account -> guest
 * An API key only ever reaches the accounts assigned to it.
 */
export async function resolveAccount(env: Env, principal: Principal, name?: string | null): Promise<Resolved> {
  const wanted = name?.trim().toLowerCase();
  const accounts = await visibleAccounts(env, principal);
  const isKey = principal.kind === "key";

  if (wanted) {
    const hit = accounts.find(
      (a) => a.name.toLowerCase() === wanted || a.username?.toLowerCase() === wanted || a.id === wanted
    );
    if (hit) {
      if (!hit.enabled) throw new AccountError(`account is disabled: ${hit.name}`, 403);
      return fromStored(hit);
    }
    if (isKey) throw new AccountError(`this API key has no account "${wanted}"`, 403);
    const source = envAccountNames(env).find((a) => a.name === wanted)?.source;
    if (source && source !== "AUTH_TOKEN") {
      return resolved({ api_key: String(env[source]) }, wanted, `env:${wanted}`);
    }
    // "main" with AUTH_TOKEN set, and "default", use the default order below.
    if (!source && wanted !== "default") throw new AccountError(`unknown account: ${wanted}`, 400);
  }

  if (!isKey && env.AUTH_TOKEN) {
    return resolved({ auth_token: env.AUTH_TOKEN, ct0: env.CT0, twid: env.TWID }, "main", "env:main");
  }
  if (!isKey && env.RETTIWT_API_KEY) return resolved({ api_key: env.RETTIWT_API_KEY }, "default", "env:default");
  const first = accounts.find((a) => a.enabled);
  if (first) return fromStored(first);
  if (isKey) throw new AccountError("this API key has no enabled account", 403);
  return { rettiwt: createRettiwt(), label: "guest", accountId: "guest" };
}

/** Why X no longer accepts the account's session, if that is what the error says. */
export function sessionProblem(e: unknown): string | undefined {
  const { status, details } = (e ?? {}) as { status?: number; details?: { code?: number }[] };
  const codes = Array.isArray(details) ? details.map((d) => d.code) : [];
  if (codes.includes(326)) return "X locked this account. Unlock it on x.com, then replace its tokens.";
  if (codes.includes(64)) return "X suspended this account.";
  // 32: could not authenticate, 89: expired token, 353: ct0 mismatch
  if (status === 401 || codes.some((c) => c === 32 || c === 89 || c === 353)) {
    return "X rejected this account's tokens. Replace them with new ones.";
  }
  return undefined;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Runs one X call as the caller's account, counting it and tracking the account's health. */
export async function withAccount<T>(
  env: Env,
  ctx: ExecutionContext,
  principal: Principal,
  account: string | null | undefined,
  route: string,
  call: (r: Rettiwt, account: Resolved) => Promise<T>
): Promise<T> {
  const resolvedAccount = await resolveAccount(env, principal, account);
  const { rettiwt, label, accountId } = resolvedAccount;
  const record = (ok: boolean, session?: UsageEvent["session"]) =>
    ctx.waitUntil(
      Promise.resolve(
        store(env).record({ keyId: principal.kind === "key" ? principal.id : "master", accountId, route, ok, session })
      ).catch((e) => console.error("usage not recorded:", e))
    );
  try {
    const result = await call(rettiwt, resolvedAccount);
    if (!resolvedAccount.skippedX) record(true, { ok: true });
    return result;
  } catch (e) {
    if (e instanceof AccountError) throw e; // refused before reaching X
    const problem = sessionProblem(e);
    record(false, problem ? { ok: false, error: problem } : undefined);
    if (problem) throw new AccountError(`account "${label}": ${problem}`, 502);
    if ((e as { status?: number })?.status === 429) {
      throw new AccountError(`account "${label}": X rate limit reached; try again later`, 429);
    }
    throw e;
  }
}

/**
 * The account's own profile. X at times refuses the lookup by id for a while,
 * when the one by username still works; it checks the session just the same.
 */
export async function ownProfile(r: Rettiwt, username?: string | null) {
  try {
    return await r.user.details();
  } catch (e) {
    if (!username || sessionProblem(e) || (e as { status?: number })?.status === 429) throw e;
    const profile = await r.user.details(username);
    // The username may belong to someone else by now.
    if (!profile || profile.id !== ownId(r)) throw e;
    return profile;
  }
}

const ownId = (r: Rettiwt) => (r.user as unknown as { config: { userId?: string } }).config.userId;

/** Numeric id of a user given by id or username, for calls that only take ids. */
export async function userId(r: Rettiwt, user: string): Promise<string> {
  if (/^\d+$/.test(user)) return user;
  const details = await r.user.details(user);
  if (!details) throw new AccountError(`user not found: ${user}`, 404);
  return details.id;
}

/** Ask X who the account is; never throws. */
export async function checkAccount(
  apiKey: string,
  username?: string | null
): Promise<{ username?: string; status: "unknown" | "ok" | "failed"; error: string | null }> {
  try {
    const r = createRettiwt(normalizeApiKey({ api_key: apiKey }));
    const me = await Promise.race([
      ownProfile(r, username),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout fetching account name")), 20000)
      ),
    ]);
    if (me?.userName) return { username: me.userName, status: "ok", error: null };
    return { status: "unknown", error: "could not fetch account name (empty response)" };
  } catch (e) {
    const problem = e instanceof AccountError ? e.message : sessionProblem(e);
    return { status: problem ? "failed" : "unknown", error: problem ?? errorMessage(e) };
  }
}
