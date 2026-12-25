// The rettiwt-api client of an account, and small lookups made with it.
import type { AxiosInstance } from "axios";
import { Rettiwt } from "rettiwt-api";
import { normalizeApiKey } from "../accounts/cookies.js";
import { AccountError, errorMessage, sessionProblem } from "../shared/errors.js";

/** Random 404s from X are retried, as rettiwt recommends; its default is not to. */
export const createRettiwt = (apiKey?: string) => new Rettiwt({ apiKey, maxRetries: 3, timeout: 30_000 });

/** rettiwt keeps this field protected; test/unit.test.ts notices when an update moves it. */
const configOf = (r: Rettiwt) =>
  (r.user as unknown as { config: { instance: AxiosInstance; userId?: string } }).config;

/** The HTTP client of one Rettiwt instance; instances live for a single call. */
export const httpClient = (r: Rettiwt) => configOf(r).instance;

const ownId = (r: Rettiwt) => configOf(r).userId;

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
