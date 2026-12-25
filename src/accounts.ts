// Account storage + resolution for rettiwt worker.
// Dashboard accounts live in KV (binding ACCOUNTS, key "accounts", JSON array).
// Secrets: RETTIWT_API = worker admin/bearer token (dashboard, REST, MCP).
// X account: AUTH_TOKEN+CT0+TWID (main/default when present); dashboard accounts;
// RETTIWT_API_KEY / RETTIWT_API_KEY_<NAME> legacy X keys.
import { Rettiwt } from "rettiwt-api";

export interface Env {
  RETTIWT_API?: string;
  RETTIWT_API_KEY?: string;
  AUTH_TOKEN?: string;
  CT0?: string;
  TWID?: string;
  WORKER_TOKEN?: string;
  ACCOUNTS?: KVNamespace;
  [key: string]: unknown;
}

export interface StoredAccount {
  id: string;
  name: string;
  username?: string;
  apiKey: string; // base64 cookie string, never sent to clients
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export class AccountError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Parse a cookie header string; values may themselves contain "=". */
function parseCookies(raw: string): Record<string, string> {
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

export async function loadStoredAccounts(env: Env): Promise<StoredAccount[]> {
  if (!env.ACCOUNTS) return [];
  const raw = await env.ACCOUNTS.get("accounts");
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveStoredAccounts(env: Env, accounts: StoredAccount[]): Promise<void> {
  if (!env.ACCOUNTS) throw new AccountError("KV binding ACCOUNTS is not configured", 501);
  await env.ACCOUNTS.put("accounts", JSON.stringify(accounts));
}

/**
 * Apply a change to a fresh copy of the accounts. They share one KV value, so
 * never save a copy read before slow work such as calling X. (KV has no
 * transactions: two writes at the same instant can still collide.)
 */
export async function updateStoredAccounts(
  env: Env,
  change: (accounts: StoredAccount[]) => StoredAccount[]
): Promise<void> {
  await saveStoredAccounts(env, change(await loadStoredAccounts(env)));
}

/** Change one account by id; 404 if it no longer exists. */
export async function patchStoredAccount(
  env: Env,
  id: string,
  patch: Partial<StoredAccount>
): Promise<StoredAccount> {
  let updated: StoredAccount | undefined;
  await updateStoredAccounts(env, (accounts) => {
    const current = accounts.find((a) => a.id === id);
    if (!current) throw new AccountError("account not found", 404);
    updated = { ...current, ...patch, updatedAt: new Date().toISOString() };
    return accounts.map((a) => (a.id === id ? updated! : a));
  });
  return updated!;
}

export function maskAccount(a: StoredAccount) {
  return {
    id: a.id,
    name: a.name,
    username: a.username ?? null,
    enabled: a.enabled,
    hasToken: Boolean(a.apiKey),
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    source: "dashboard" as const,
  };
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

export interface Resolved {
  rettiwt: Rettiwt;
  label: string;
  authenticated: boolean;
}

function fromApiKey(key: string | undefined, label: string): Resolved {
  if (!key) return { rettiwt: new Rettiwt(), label, authenticated: false };
  return fromCookies({ api_key: key }, label);
}

function fromCookies(input: Parameters<typeof normalizeApiKey>[0], label: string): Resolved {
  try {
    return {
      rettiwt: new Rettiwt({ apiKey: normalizeApiKey(input) }),
      label,
      authenticated: true,
    };
  } catch (e) {
    if (e instanceof AccountError) throw new AccountError(`account "${label}": ${e.message}`, e.status);
    throw e;
  }
}

/**
 * Resolution order:
 *  named: enabled dashboard account -> env account as listed by envAccountNames
 *  default: AUTH_TOKEN+CT0+TWID -> RETTIWT_API_KEY
 *           -> first enabled dashboard account -> guest
 */
export async function resolveAccount(env: Env, name?: string | null): Promise<Resolved> {
  const wanted = name?.trim().toLowerCase();
  const stored = await loadStoredAccounts(env);

  if (wanted) {
    const hit = stored.find(
      (a) => a.name.toLowerCase() === wanted || a.username?.toLowerCase() === wanted
    );
    if (hit) {
      if (!hit.enabled) throw new AccountError(`account is disabled: ${hit.name}`, 403);
      return fromApiKey(hit.apiKey, hit.name);
    }
    const source = envAccountNames(env).find((a) => a.name === wanted)?.source;
    if (source && source !== "AUTH_TOKEN") return fromApiKey(String(env[source]), wanted);
    // "main" with AUTH_TOKEN set, and "default", use the default order below.
    if (!source && wanted !== "default") throw new AccountError(`unknown account: ${wanted}`, 400);
  }

  if (env.AUTH_TOKEN) {
    return fromCookies({ auth_token: env.AUTH_TOKEN, ct0: env.CT0, twid: env.TWID }, "main");
  }
  if (env.RETTIWT_API_KEY) return fromApiKey(env.RETTIWT_API_KEY, "default");
  const first = stored.find((a) => a.enabled);
  if (first) return fromApiKey(first.apiKey, first.name);
  return fromApiKey(undefined, "guest");
}

/**
 * Home feed page of about `count` posts. Rettiwt's feed methods take no count
 * although the request behind them does, so add it on the way through.
 */
export function homeFeed(r: Rettiwt, feed: "recommended" | "followed", count: number, cursor?: string) {
  const user = r.user as any;
  const request = user.request;
  user.request = (resource: unknown, args: object) => request.call(user, resource, { ...args, count });
  return r.user[feed](cursor);
}

/** Try to fetch the account's own username; never throws. */
export async function fetchUsername(
  apiKey: string
): Promise<{ username?: string; error?: string }> {
  try {
    const r = new Rettiwt({ apiKey: normalizeApiKey({ api_key: apiKey }) });
    const me = await Promise.race([
      r.user.details(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout fetching account name")), 20000)
      ),
    ]);
    if (me?.userName) return { username: me.userName };
    return { error: "could not fetch account name (empty response)" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
