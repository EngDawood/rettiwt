// Errors this worker raises on purpose, and what X's errors mean for an account.
export class AccountError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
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
