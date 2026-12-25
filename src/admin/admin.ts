// Management API behind the dashboard: accounts, API keys, usage.
import { envAccountNames, publicAccount } from "../accounts/accounts.js";
import { normalizeApiKey, readApiKey } from "../accounts/cookies.js";
import { type Env, store } from "../shared/env.js";
import { AccountError } from "../shared/errors.js";
import type { ApiKey, StoredAccount } from "../store/store.js";
import { checkAccount } from "../x/client.js";

/** Never cached: these answers can hold tokens. */
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });

const notFound = (what: string) => new AccountError(`${what} not found`, 404);

const maskKey = ({ token, ...key }: ApiKey) => ({
  ...key,
  token: token && `${token.slice(0, 8)}…${token.slice(-4)}`,
});

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** Name in a change request: absent means keep, blank is a mistake. */
function newName(b: Record<string, unknown>): string | undefined {
  const name = text(b.name);
  if (b.name !== undefined && !name) throw new AccountError("name cannot be empty");
  return name;
}

const nameTaken = (accounts: StoredAccount[], name: string, exceptId?: string) =>
  accounts.some((a) => a.id !== exceptId && a.name.toLowerCase() === name.toLowerCase());

async function addAccount(env: Env, b: Record<string, any>): Promise<Response> {
  const apiKey = normalizeApiKey(b);
  const { twid } = readApiKey(apiKey);
  const accounts = await store(env).accounts();
  const same = accounts.find((a) => readApiKey(a.apiKey).twid === twid);
  if (same) throw new AccountError(`already connected as "${same.name}"; replace its tokens instead`, 409);
  let name = text(b.name);
  if (name && nameTaken(accounts, name)) throw new AccountError(`the name "${name}" is taken`, 409);

  const check = await checkAccount(apiKey);
  if (!name) {
    const fallback = `user-${twid!.replace(/\D+/g, "")}`;
    name = check.username && !nameTaken(accounts, check.username) ? check.username : fallback;
  }
  const account = await store(env).addAccount({
    name,
    username: check.username ?? null,
    apiKey,
    status: check.status,
    lastError: check.error,
  });
  return json({ account: publicAccount(account), fetchError: check.error }, 201);
}

async function patchAccount(env: Env, target: StoredAccount, b: Record<string, any>): Promise<Response> {
  const patch: Partial<StoredAccount> = {};
  let fetchError: string | null = null;
  const name = newName(b);
  if (name) {
    if (nameTaken(await store(env).accounts(), name, target.id)) {
      throw new AccountError(`the name "${name}" is taken`, 409);
    }
    patch.name = name;
  }
  if (typeof b.enabled === "boolean") patch.enabled = b.enabled;
  // Any of them, even blank, means new tokens; normalizeApiKey says what is missing.
  if ([b.auth_token, b.ct0, b.twid, b.api_key].some((v) => v != null)) {
    patch.apiKey = normalizeApiKey(b);
    // API keys point at this account, so it must stay the same X user.
    const before = readApiKey(target.apiKey).twid;
    if (before && before !== readApiKey(patch.apiKey).twid) {
      throw new AccountError("these tokens belong to a different X account; add it as a new account", 409);
    }
    const check = await checkAccount(patch.apiKey);
    if (check.username) patch.username = check.username;
    patch.status = check.status;
    patch.lastError = fetchError = check.error;
  }
  if (!Object.keys(patch).length) {
    throw new AccountError("nothing to change: provide name, enabled, or auth_token + ct0 + twid");
  }
  const account = await store(env).patchAccount(target.id, patch);
  if (!account) throw notFound("account");
  return json({ account: publicAccount(account), fetchError });
}

async function accountIds(env: Env, value: unknown): Promise<string[]> {
  const ids = Array.isArray(value) ? [...new Set(value.map(String))] : [];
  if (!ids.length) throw new AccountError("choose at least one account");
  const known = (await store(env).accounts()).map((a) => a.id);
  if (ids.some((id) => !known.includes(id))) throw notFound("account");
  return ids;
}

/** `path` starts with /api/ and the caller is already known to be a manager. */
export async function handleAdmin(req: Request, env: Env, path: string): Promise<Response> {
  const [, , resource, id, action, ...rest] = path.split("/");
  const route = rest.length ? "" : `${req.method} ${resource}${id ? "/:id" : ""}${action ? `/${action}` : ""}`;
  const body = async () => ((await req.json().catch(() => null)) ?? {}) as Record<string, any>;
  const s = store(env);

  if (resource === "accounts") {
    if (route === "GET accounts") {
      return json({ accounts: (await s.accounts()).map(publicAccount), envAccounts: envAccountNames(env) });
    }
    if (route === "POST accounts") return addAccount(env, await body());
    const target = (await s.accounts()).find((a) => a.id === id);
    if (!target) throw notFound("account");
    switch (route) {
      case "GET accounts/:id":
        return json({ account: publicAccount(target) });
      case "GET accounts/:id/tokens":
        return json({ ...readApiKey(target.apiKey), api_key: target.apiKey });
      case "POST accounts/:id/test": {
        if (!target.apiKey) return json({ username: null, status: "failed", error: target.lastError });
        const check = await checkAccount(target.apiKey, target.username);
        await s.patchAccount(target.id, {
          ...(check.username ? { username: check.username } : {}),
          // A timeout or an X outage says nothing about the tokens.
          ...(check.status === "unknown" ? {} : { status: check.status, lastError: check.error }),
        });
        return json({ username: check.username ?? null, status: check.status, error: check.error });
      }
      case "PATCH accounts/:id":
        return patchAccount(env, target, await body());
      case "DELETE accounts/:id":
        await s.deleteAccount(target.id);
        return json({ ok: true });
    }
  }

  if (resource === "keys") {
    if (route === "GET keys") return json({ keys: (await s.keys()).map(maskKey) });
    if (route === "POST keys") {
      const b = await body();
      const name = text(b.name);
      if (!name) throw new AccountError("name required");
      return json({ key: await s.addKey(name, await accountIds(env, b.accountIds)) }, 201);
    }
    if (route === "GET keys/:id/token") {
      const key = (await s.keys()).find((k) => k.id === id);
      if (!key) throw notFound("API key");
      if (!key.token) throw new AccountError("this key cannot be decrypted (ENCRYPTION_KEY changed); regenerate it", 409);
      return json({ token: key.token });
    }
    if (route === "PATCH keys/:id") {
      const b = await body();
      const key = await s.patchKey(id, {
        name: newName(b),
        enabled: typeof b.enabled === "boolean" ? b.enabled : undefined,
        accountIds: b.accountIds === undefined ? undefined : await accountIds(env, b.accountIds),
      });
      if (!key) throw notFound("API key");
      return json({ key: maskKey(key) });
    }
    if (route === "POST keys/:id/regenerate") {
      const key = await s.patchKey(id, { regenerate: true });
      if (!key) throw notFound("API key");
      return json({ key });
    }
    if (route === "DELETE keys/:id") {
      if (!(await s.deleteKey(id))) throw notFound("API key");
      return json({ ok: true });
    }
  }

  if (route === "GET usage") {
    const q = new URL(req.url).searchParams;
    const days = Math.min(Math.max(Math.trunc(Number(q.get("days"))) || 30, 1), 90);
    return json(await s.usage(days, q.get("key") || null, q.get("account") || null));
  }
  throw new AccountError("not found", 404);
}
