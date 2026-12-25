import type { Store } from "../store/store.js";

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
