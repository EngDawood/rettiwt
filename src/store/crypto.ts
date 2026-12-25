// Hashes, random tokens, and the encryption of stored secrets.

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

export function randomToken(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Eight digits: with the limits in store.ts, guessing has no realistic chance. */
export function randomCode(): string {
  const limit = 4_200_000_000; // largest multiple of 1e8 below 2^32, to avoid bias
  let n: number;
  do n = crypto.getRandomValues(new Uint32Array(1))[0];
  while (n >= limit);
  return String(n % 100_000_000).padStart(8, "0");
}

const SEALED = "enc:v1:";

/** Encrypts with AES-256-GCM; without a secret, text is stored as it is. */
export class Vault {
  private key?: Promise<CryptoKey>;

  constructor(private secret?: string) {}

  static isSealed(stored: string): boolean {
    return stored.startsWith(SEALED);
  }

  private getKey(): Promise<CryptoKey> | undefined {
    if (!this.secret) return undefined;
    return (this.key ??= crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(this.secret))
      .then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"])));
  }

  async seal(text: string): Promise<string> {
    const key = await this.getKey();
    if (!key) return text;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
    return `${SEALED}${toBase64(iv)}.${toBase64(new Uint8Array(data))}`;
  }

  /** null when it cannot be decrypted. */
  async open(stored: string): Promise<string | null> {
    if (!Vault.isSealed(stored)) return stored;
    try {
      const [iv, data] = stored.slice(SEALED.length).split(".")
        .map((part) => Uint8Array.from(atob(part), (c) => c.charCodeAt(0)));
      const key = await this.getKey();
      if (!key) return null;
      return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data));
    } catch {
      return null;
    }
  }
}
