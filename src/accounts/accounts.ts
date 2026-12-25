// X accounts: choosing the account of a request, running calls as it.
// Accounts live in the Store (see store/store.ts). Accounts can also come from secrets:
// AUTH_TOKEN+CT0+TWID (main/default when present), RETTIWT_API_KEY and
// RETTIWT_API_KEY_<NAME>; only the master token can use those.
import type { Rettiwt } from "rettiwt-api";
import { type Env, store } from "../shared/env.js";
import { AccountError, sessionProblem } from "../shared/errors.js";
import type { StoredAccount, UsageEvent } from "../store/store.js";
import { createRettiwt } from "../x/client.js";
import { normalizeApiKey } from "./cookies.js";

/** Who is calling; see auth/auth.ts. */
export type Principal = { kind: "admin" } | { kind: "key"; id: string; accountIds: string[] };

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
