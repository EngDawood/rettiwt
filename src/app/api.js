// Calls to the worker, with the session cookie of this browser.
let loggedOut = () => {};

/** What to do when the session has ended. */
export const onLoggedOut = (run) => { loggedOut = run; };

export async function api(path, method = "GET", body) {
  const res = await fetch(path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith("/auth/")) loggedOut();
  if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
  return data;
}
