// The three X cookies an account needs, and the rettiwt apiKey made from them.
import { AccountError } from "../shared/errors.js";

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
