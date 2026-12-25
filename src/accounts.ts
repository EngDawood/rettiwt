// Account storage + resolution for rettiwt worker.
// Dashboard accounts live in KV (binding ACCOUNTS, key "accounts", JSON array).
// Env accounts: AUTH_TOKEN+CT0 (main/default when present), RETTIWT_API,
// RETTIWT_API_KEY, RETTIWT_API_KEY_<NAME> (legacy multi-account).
import { Rettiwt } from "rettiwt-api";

export interface Env {
  RETTIWT_API?: string;
  RETTIWT_API_KEY?: string;
  AUTH_TOKEN?: string;
  CT0?: string;
  WORKER_TOKEN?: string;
  MCP_AUTH_TOKEN?: string;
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

/** Build a Rettiwt apiKey (base64 cookie string) from user input. */
export function normalizeApiKey(input: {
  auth_token?: string;
  ct0?: string;
  api_key?: string;
}): string {
  const auth = input.auth_token?.trim();
  const ct0 = input.ct0?.trim();
  const key = input.api_key?.trim();
  if (auth) {
    const cookies = ct0 ? `auth_token=${auth}; ct0=${ct0}` : `auth_token=${auth}`;
    return btoa(cookies);
  }
  if (key) {
    // Raw cookie string ("auth_token=..; ct0=..") -> encode; otherwise
    // assume it is already the base64 api key Rettiwt expects.
    if (key.includes("=")) return btoa(key);
    return key;
  }
  throw new AccountError("provide auth_token (+ct0) or api_key");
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
  if (env.RETTIWT_API) out.push({ name: "default", source: "RETTIWT_API" });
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

function fromApiKey(apiKey: string | undefined, label: string): Resolved {
  return {
    rettiwt: new Rettiwt(apiKey ? { apiKey } : undefined),
    label,
    authenticated: Boolean(apiKey),
  };
}

/**
 * Resolution order:
 *  named: enabled dashboard account -> RETTIWT_API_KEY_<NAME> env
 *  default: AUTH_TOKEN+CT0 -> RETTIWT_API -> RETTIWT_API_KEY
 *           -> first enabled dashboard account -> guest
 */
export async function resolveAccount(env: Env, name?: string | null): Promise<Resolved> {
  const wanted = name?.trim().toLowerCase();
  const stored = await loadStoredAccounts(env);

  if (wanted && wanted !== "default") {
    const hit = stored.find(
      (a) => a.name.toLowerCase() === wanted || a.username?.toLowerCase() === wanted
    );
    if (hit) {
      if (!hit.enabled) throw new AccountError(`account is disabled: ${hit.name}`, 403);
      return fromApiKey(hit.apiKey, hit.name);
    }
    const envKey = env[`RETTIWT_API_KEY_${wanted.toUpperCase()}`];
    if (typeof envKey === "string" && envKey) return fromApiKey(envKey, wanted);
    throw new AccountError(`unknown account: ${wanted}`, 400);
  }

  if (env.AUTH_TOKEN) {
    return fromApiKey(
      normalizeApiKey({ auth_token: env.AUTH_TOKEN, ct0: env.CT0 }),
      "main"
    );
  }
  if (env.RETTIWT_API) return fromApiKey(env.RETTIWT_API, "default");
  if (env.RETTIWT_API_KEY) return fromApiKey(env.RETTIWT_API_KEY, "default");
  const first = stored.find((a) => a.enabled);
  if (first) return fromApiKey(first.apiKey, first.name);
  return fromApiKey(undefined, "guest");
}

/** Try to fetch the account's own username; never throws. */
export async function fetchUsername(
  apiKey: string
): Promise<{ username?: string; error?: string }> {
  try {
    const r = new Rettiwt({ apiKey });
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
