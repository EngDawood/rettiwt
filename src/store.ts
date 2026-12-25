// All state of the worker, in one SQLite Durable Object: X accounts, API keys,
// usage counts, dashboard logins. One object keeps every change atomic, which
// login attempt limits and usage counters need.
// X cookies and API keys are encrypted with the ENCRYPTION_KEY secret when it is set.
// RPC drops error classes, so methods return null/undefined instead of throwing.
import { DurableObject } from "cloudflare:workers";
import type { Env } from "./accounts.js";

export type AccountStatus = "unknown" | "ok" | "failed";

export interface StoredAccount {
  id: string;
  name: string;
  username: string | null;
  apiKey: string; // base64 cookie string for rettiwt; "" when it cannot be decrypted
  enabled: boolean;
  status: AccountStatus;
  lastError: string | null;
  checkedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiKey {
  id: string;
  name: string;
  token: string | null; // null when it cannot be decrypted; the key itself still works
  enabled: boolean;
  accountIds: string[]; // first enabled one is the key's default account
  createdAt: string;
  lastUsedAt: string | null;
  requests30d: number;
  errors30d: number;
}

export interface UsageEvent {
  keyId: string;
  accountId: string;
  route: string;
  ok: boolean;
  /** Set when the call showed whether X still accepts the account's session. */
  session?: { ok: true } | { ok: false; error: string };
}

export interface Usage {
  days: { day: string; ok: number; errors: number }[];
  routes: { route: string; ok: number; errors: number }[];
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CODE_TTL = 10 * MINUTE;
const CODE_ATTEMPTS = 5;
const CODES_PER_HOUR = 10;
const CODES_PER_IP = 3; // per CODE_TTL
const SESSION_TTL = 7 * DAY;
const USAGE_DAYS = 90;
const FEED_PAGE_TTL = 15 * MINUTE;

const SEALED = "enc:v1:";
const UNREADABLE = "The saved tokens cannot be decrypted: ENCRYPTION_KEY was changed or removed. Replace the tokens.";

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const now = () => new Date().toISOString();

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

function randomToken(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Eight digits: with the limits above, guessing has no realistic chance. */
function randomCode(): string {
  const limit = 4_200_000_000; // largest multiple of 1e8 below 2^32, to avoid bias
  let n: number;
  do n = crypto.getRandomValues(new Uint32Array(1))[0];
  while (n >= limit);
  return String(n % 100_000_000).padStart(8, "0");
}

const toAccount = (r: any, apiKey: string | null): StoredAccount => ({
  id: r.id,
  name: r.name,
  username: r.username,
  apiKey: apiKey ?? "",
  enabled: Boolean(r.enabled),
  status: apiKey === null ? "failed" : r.status,
  lastError: apiKey === null ? UNREADABLE : r.last_error,
  checkedAt: r.checked_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export class Store extends DurableObject<Env> {
  private prunedOn = "";

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.run(`CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT, api_key TEXT NOT NULL,
        enabled INTEGER NOT NULL, status TEXT NOT NULL, last_error TEXT, checked_at TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
      this.run(`CREATE TABLE IF NOT EXISTS keys (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, token TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
        enabled INTEGER NOT NULL, created_at TEXT NOT NULL, last_used_at TEXT)`);
      this.run(`CREATE TABLE IF NOT EXISTS key_accounts (
        key_id TEXT NOT NULL, account_id TEXT NOT NULL, position INTEGER NOT NULL,
        PRIMARY KEY (key_id, account_id))`);
      this.run(`CREATE TABLE IF NOT EXISTS usage (
        day TEXT NOT NULL, key_id TEXT NOT NULL, account_id TEXT NOT NULL, route TEXT NOT NULL,
        ok INTEGER NOT NULL, errors INTEGER NOT NULL,
        PRIMARY KEY (day, key_id, account_id, route))`);
      this.run(`CREATE TABLE IF NOT EXISTS login_codes (
        id TEXT PRIMARY KEY, code_hash TEXT NOT NULL, subject TEXT NOT NULL, ip TEXT NOT NULL,
        attempts INTEGER NOT NULL, created_at INTEGER NOT NULL)`);
      this.run(`CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, subject TEXT NOT NULL, expires_at INTEGER NOT NULL)`);
      this.run(`CREATE TABLE IF NOT EXISTS feed_pages (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, page TEXT NOT NULL, created_at INTEGER NOT NULL)`);
      this.run(`CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY, value TEXT NOT NULL)`);
      await this.importFromKv();
      await this.sealStored();
    });
  }

  private run(sql: string, ...args: (string | number | null)[]): any[] {
    return this.ctx.storage.sql.exec(sql, ...args).toArray();
  }

  // ---- encryption (AES-256-GCM) ----
  // Awaiting crypto lets other requests in, so seal before a write and open after
  // a read; never in the middle of a read-change-write.

  private cipherKey?: Promise<CryptoKey>;

  private getCipherKey(): Promise<CryptoKey> | undefined {
    const secret = this.env.ENCRYPTION_KEY;
    if (!secret) return undefined;
    return (this.cipherKey ??= crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(secret))
      .then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"])));
  }

  private async seal(text: string): Promise<string> {
    const key = await this.getCipherKey();
    if (!key) return text;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
    return `${SEALED}${toBase64(iv)}.${toBase64(new Uint8Array(data))}`;
  }

  private async open(stored: string): Promise<string | null> {
    if (!stored.startsWith(SEALED)) return stored;
    try {
      const [iv, data] = stored.slice(SEALED.length).split(".")
        .map((part) => Uint8Array.from(atob(part), (c) => c.charCodeAt(0)));
      const key = await this.getCipherKey();
      if (!key) return null;
      return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data));
    } catch {
      return null;
    }
  }

  /** Encrypts what was saved before ENCRYPTION_KEY was set. */
  private async sealStored() {
    if (!this.env.ENCRYPTION_KEY) return;
    for (const [table, column] of [["accounts", "api_key"], ["keys", "token"]]) {
      for (const row of this.run(`SELECT id, ${column} AS value FROM ${table}`)) {
        if (row.value.startsWith(SEALED)) continue;
        this.run(`UPDATE ${table} SET ${column} = ? WHERE id = ?`, await this.seal(row.value), row.id);
      }
    }
  }

  /** Accounts used to be one JSON array in KV. It is left there untouched. */
  private async importFromKv() {
    if (this.run("SELECT 1 FROM meta WHERE name = 'kv_imported'").length) return;
    // A failed read throws, so that the import is tried again on the next request.
    const raw = await this.env.ACCOUNTS?.get("accounts");
    let old: any[] = [];
    try {
      const parsed = JSON.parse(raw || "[]");
      if (Array.isArray(parsed)) old = parsed;
    } catch {
      console.error("KV value 'accounts' is not valid JSON; nothing imported");
    }
    const keys = await Promise.all(old.map(() => this.newToken()));
    this.ctx.storage.transactionSync(() => {
      old.forEach((a, i) => this.insertAccount({ ...a, status: "unknown" }, a.apiKey, keys[i]));
      this.run("INSERT INTO meta VALUES ('kv_imported', ?)", now());
    });
  }

  // ---- accounts ----

  async accounts(): Promise<StoredAccount[]> {
    const rows = this.run("SELECT * FROM accounts ORDER BY created_at, id");
    return Promise.all(rows.map(async (r) => toAccount(r, await this.open(r.api_key))));
  }

  private async account(id: string): Promise<StoredAccount | null> {
    return (await this.accounts()).find((a) => a.id === id) ?? null;
  }

  private insertAccount(
    a: Partial<StoredAccount> & { name: string },
    sealedApiKey: string,
    key: { hash: string; sealed: string }
  ): string {
    const id = a.id ?? crypto.randomUUID();
    const at = now();
    this.run(
      "INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id, a.name, a.username ?? null, sealedApiKey, a.enabled === false ? 0 : 1, a.status ?? "unknown",
      a.lastError ?? null, a.status && a.status !== "unknown" ? at : null, a.createdAt ?? at, a.updatedAt ?? at
    );
    this.insertKey(a.name, [id], key);
    return id;
  }

  /** Adds the account together with an API key of its own. */
  async addAccount(a: Partial<StoredAccount> & { name: string; apiKey: string }): Promise<StoredAccount> {
    const [sealed, key] = await Promise.all([this.seal(a.apiKey), this.newToken()]);
    const id = this.ctx.storage.transactionSync(() => this.insertAccount(a, sealed, key));
    return (await this.account(id))!;
  }

  async patchAccount(id: string, patch: Partial<StoredAccount>): Promise<StoredAccount | null> {
    const sealed = patch.apiKey === undefined ? null : await this.seal(patch.apiKey);
    const [r] = this.run("SELECT * FROM accounts WHERE id = ?", id);
    if (!r) return null;
    this.run(
      `UPDATE accounts SET name = ?, username = ?, api_key = ?, enabled = ?, status = ?, last_error = ?,
        checked_at = ?, updated_at = ? WHERE id = ?`,
      patch.name ?? r.name, patch.username ?? r.username, sealed ?? r.api_key,
      patch.enabled === undefined ? r.enabled : patch.enabled ? 1 : 0, patch.status ?? r.status,
      patch.lastError === undefined ? r.last_error : patch.lastError, patch.status ? now() : r.checked_at, now(), id
    );
    return this.account(id);
  }

  /** Also removes the account from every key, and keys that had only this one. */
  deleteAccount(id: string): void {
    this.ctx.storage.transactionSync(() => {
      this.run("DELETE FROM accounts WHERE id = ?", id);
      this.run(
        `DELETE FROM keys WHERE id IN (SELECT key_id FROM key_accounts GROUP BY key_id
          HAVING COUNT(*) = 1 AND MAX(account_id) = ?)`,
        id
      );
      this.run("DELETE FROM key_accounts WHERE account_id = ?", id);
    });
  }

  // ---- API keys ----

  async keys(): Promise<ApiKey[]> {
    const since = dayOf(Date.now() - 29 * DAY);
    const links = this.run("SELECT * FROM key_accounts ORDER BY position");
    const rows = this.run(
      `SELECT k.*, COALESCE(SUM(u.ok), 0) AS n_ok, COALESCE(SUM(u.errors), 0) AS n_errors
        FROM keys k LEFT JOIN usage u ON u.key_id = k.id AND u.day >= ?
        GROUP BY k.id ORDER BY k.created_at, k.id`,
      since
    );
    return Promise.all(rows.map(async (r) => ({
      id: r.id,
      name: r.name,
      token: await this.open(r.token),
      enabled: Boolean(r.enabled),
      accountIds: links.filter((l) => l.key_id === r.id).map((l) => l.account_id),
      createdAt: r.created_at,
      lastUsedAt: r.last_used_at,
      requests30d: r.n_ok + r.n_errors,
      errors30d: r.n_errors,
    })));
  }

  private async newToken() {
    const token = `rtw_${randomToken()}`;
    return { hash: await sha256(token), sealed: await this.seal(token) };
  }

  private insertKey(name: string, accountIds: string[], token: { hash: string; sealed: string }): string {
    const id = crypto.randomUUID();
    this.run("INSERT INTO keys VALUES (?, ?, ?, ?, 1, ?, NULL)", id, name, token.sealed, token.hash, now());
    this.linkKey(id, accountIds);
    return id;
  }

  private linkKey(id: string, accountIds: string[]) {
    this.run("DELETE FROM key_accounts WHERE key_id = ?", id);
    accountIds.forEach((a, i) => this.run("INSERT INTO key_accounts VALUES (?, ?, ?)", id, a, i));
  }

  async addKey(name: string, accountIds: string[]): Promise<ApiKey> {
    const token = await this.newToken();
    const id = this.ctx.storage.transactionSync(() => this.insertKey(name, accountIds, token));
    return (await this.keys()).find((k) => k.id === id)!;
  }

  async patchKey(
    id: string,
    patch: { name?: string; enabled?: boolean; accountIds?: string[]; regenerate?: boolean }
  ): Promise<ApiKey | null> {
    const token = patch.regenerate ? await this.newToken() : null;
    const [r] = this.run("SELECT * FROM keys WHERE id = ?", id);
    if (!r) return null;
    this.ctx.storage.transactionSync(() => {
      this.run(
        "UPDATE keys SET name = ?, enabled = ?, token = ?, token_hash = ? WHERE id = ?",
        patch.name ?? r.name, patch.enabled === undefined ? r.enabled : patch.enabled ? 1 : 0,
        token?.sealed ?? r.token, token?.hash ?? r.token_hash, id
      );
      if (patch.accountIds) this.linkKey(id, patch.accountIds);
    });
    return (await this.keys()).find((k) => k.id === id) ?? null;
  }

  deleteKey(id: string): boolean {
    this.run("DELETE FROM key_accounts WHERE key_id = ?", id);
    return this.run("DELETE FROM keys WHERE id = ? RETURNING id", id).length > 0;
  }

  /** The enabled key with this token, if any. */
  async findKey(token: string): Promise<{ id: string; accountIds: string[] } | null> {
    const [key] = this.run("SELECT id FROM keys WHERE token_hash = ? AND enabled = 1", await sha256(token));
    if (!key) return null;
    const links = this.run("SELECT account_id FROM key_accounts WHERE key_id = ? ORDER BY position", key.id);
    return { id: key.id, accountIds: links.map((l) => l.account_id) };
  }

  // ---- usage ----

  record(e: UsageEvent): void {
    const today = dayOf(Date.now());
    this.run(
      `INSERT INTO usage VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT DO UPDATE SET ok = ok + excluded.ok, errors = errors + excluded.errors`,
      today, e.keyId, e.accountId, e.route, e.ok ? 1 : 0, e.ok ? 0 : 1
    );
    this.run("UPDATE keys SET last_used_at = ? WHERE id = ?", now(), e.keyId);
    if (e.session) {
      const status = e.session.ok ? "ok" : "failed";
      const error = e.session.ok ? null : e.session.error;
      this.run(
        "UPDATE accounts SET status = ?, last_error = ?, checked_at = ? WHERE id = ? AND (status <> ? OR last_error IS NOT ?)",
        status, error, now(), e.accountId, status, error
      );
    }
    if (this.prunedOn !== today) {
      this.run("DELETE FROM usage WHERE day < ?", dayOf(Date.now() - USAGE_DAYS * DAY));
      this.prunedOn = today;
    }
  }

  /** Counts for the last `days` days (UTC), every day present. */
  usage(days: number, keyId: string | null, accountId: string | null): Usage {
    const where = "day >= ? AND (? IS NULL OR key_id = ?) AND (? IS NULL OR account_id = ?)";
    const args = [dayOf(Date.now() - (days - 1) * DAY), keyId, keyId, accountId, accountId];
    const byDay = new Map(
      this.run(`SELECT day, SUM(ok) AS ok, SUM(errors) AS errors FROM usage WHERE ${where} GROUP BY day`, ...args)
        .map((r) => [r.day, r])
    );
    return {
      days: Array.from({ length: days }, (_, i) => {
        const day = dayOf(Date.now() - (days - 1 - i) * DAY);
        return { day, ok: byDay.get(day)?.ok ?? 0, errors: byDay.get(day)?.errors ?? 0 };
      }),
      routes: this.run(
        `SELECT route, SUM(ok) AS ok, SUM(errors) AS errors FROM usage WHERE ${where}
          GROUP BY route ORDER BY SUM(ok) + SUM(errors) DESC, route`,
        ...args
      ).map((r) => ({ route: r.route, ok: r.ok, errors: r.errors })),
    };
  }

  // ---- dashboard login ----

  /** A new login code, or null when too many were requested recently. */
  async startLogin(subject: string, ip: string): Promise<{ id: string; code: string } | null> {
    const code = randomCode();
    const id = randomToken();
    const hash = await sha256(`${id}:${code}`);
    // No awaits from here on: the limit check and the insert must be one step.
    const t = Date.now();
    this.run("DELETE FROM login_codes WHERE created_at < ?", t - 60 * MINUTE);
    const [{ n }] = this.run("SELECT COUNT(*) AS n FROM login_codes");
    const [{ mine }] = this.run(
      "SELECT COUNT(*) AS mine FROM login_codes WHERE ip = ? AND created_at > ?", ip, t - CODE_TTL
    );
    if (n >= CODES_PER_HOUR || mine >= CODES_PER_IP) return null;
    this.run("INSERT INTO login_codes VALUES (?, ?, ?, ?, 0, ?)", id, hash, subject, ip, t);
    return { id, code };
  }

  /** Session token for a correct code. A code works once and allows few attempts. */
  async finishLogin(id: string, code: string): Promise<string | null> {
    const hash = await sha256(`${id}:${code}`);
    const [row] = this.run(
      "UPDATE login_codes SET attempts = attempts + 1 WHERE id = ? AND created_at > ? RETURNING *",
      id, Date.now() - CODE_TTL
    );
    if (!row || row.attempts > CODE_ATTEMPTS || row.code_hash !== hash) return null;
    // Spent, but kept for the hourly limit.
    this.run("UPDATE login_codes SET attempts = ? WHERE id = ?", CODE_ATTEMPTS, id);
    return this.createSession(row.subject);
  }

  async createSession(subject: string): Promise<string> {
    const token = randomToken();
    const hash = await sha256(token);
    this.run("DELETE FROM sessions WHERE expires_at < ?", Date.now());
    this.run("INSERT INTO sessions VALUES (?, ?, ?)", hash, subject, Date.now() + SESSION_TTL);
    return token;
  }

  async sessionSubject(token: string): Promise<string | null> {
    const hash = await sha256(token);
    const [row] = this.run("SELECT subject FROM sessions WHERE token_hash = ? AND expires_at > ?", hash, Date.now());
    return row?.subject ?? null;
  }

  async endSession(token: string): Promise<void> {
    this.run("DELETE FROM sessions WHERE token_hash = ?", await sha256(token));
  }

  // ---- home feed pages, see feed.ts ----

  async saveFeedPage(owner: string, page: string): Promise<string> {
    const id = crypto.randomUUID();
    this.run("DELETE FROM feed_pages WHERE created_at < ?", Date.now() - FEED_PAGE_TTL);
    this.run("INSERT INTO feed_pages (id, owner, page, created_at) VALUES (?, ?, ?, ?)", id, owner, page, Date.now());
    return id;
  }

  async feedPage(id: string, owner: string): Promise<string | null> {
    const [row] = this.run(
      "SELECT page FROM feed_pages WHERE id = ? AND owner = ? AND created_at >= ?",
      id, owner, Date.now() - FEED_PAGE_TTL
    );
    return row?.page ?? null;
  }
}
