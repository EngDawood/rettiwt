import { api } from "../api.js";
import { keyRow, statusBadge } from "../components.js";
import { button, card, field, h, header, input, secret, switchBox, when } from "../dom.js";
import { flashNext, go, render } from "../router.js";
import { usagePanel } from "./usage.js";

export async function accounts(id) {
  if (id === "new") return newAccount();
  if (id) return account(id);
  header("Accounts", "Your X accounts. Open one to see its tokens, API keys and usage.",
    button("New account", () => go("#/accounts/new"), "primary", false));
  const { accounts, envAccounts } = await api("/api/accounts");
  if (!accounts.length && !envAccounts.length) return [card(h("div", { className: "empty" }, "No accounts yet. Add your first account to get started."))];
  const rows = accounts.map((a) => h("tr", {},
    h("td", {}, h("button", { className: "link", type: "button", onclick: () => go(`#/accounts/${a.id}`) }, a.name)),
    h("td", {}, a.username ? "@" + a.username : h("span", { className: "desc" }, "unknown")),
    h("td", {}, statusBadge(a)),
    h("td", {}, switchBox(a.enabled, `Enable ${a.name}`, async (enabled) => { await api(`/api/accounts/${a.id}`, "PATCH", { enabled }); render(); })),
    h("td", {}, h("div", { className: "row", style: "justify-content:flex-end" },
      a.status === "failed" && button("Replace tokens", () => go(`#/accounts/${a.id}?replace=1`), "primary"),
      button("Open", () => go(`#/accounts/${a.id}`))))));
  const env = envAccounts.map((a) => h("tr", {}, h("td", {}, h("strong", {}, a.name)), h("td", { className: "desc" }, "set by the secret " + a.source),
    h("td", {}, h("span", { className: "badge outline" }, "Secret")), h("td", {}), h("td", {})));
  return [card(h("table", {}, h("thead", {}, h("tr", {}, ["Name", "Username", "Status", "Enabled", ""].map((t) => h("th", {}, t)))), h("tbody", {}, env, rows)))];
}

function newAccount() {
  header("New account", "Connect an X account. It gets an API key of its own.");
  return [card(tokenForm("Add account", async (b) => {
    const r = await api("/api/accounts", "POST", b);
    await go(`#/accounts/${r.account.id}`);
    flashNext(r.fetchError ? `Account added, but testing it failed: ${r.fetchError}` : `Account added: ${r.account.name}`, !r.fetchError);
  }, true))];
}

async function account(id) {
  const [{ account: a }, { keys }, { accounts }] = await Promise.all([api(`/api/accounts/${id}`), api("/api/keys"), api("/api/accounts")]);
  const path = `/api/accounts/${id}`;
  header(a.name, a.username ? "@" + a.username : "Username unknown", statusBadge(a));
  let tokens;
  const load = (name) => async () => (tokens ??= await api(path + "/tokens"))[name];
  const dots = "••••••••••••";
  const form = h("div", { className: "hidden", style: "margin-top:24px" }, h("h2", {}, "Replace tokens"),
    tokenForm("Save new tokens", async (b) => {
      const r = await api(path, "PATCH", b);
      flashNext(r.fetchError ? `Tokens saved, but testing them failed: ${r.fetchError}` : "New tokens saved and working.", !r.fetchError);
      go(`#/accounts/${id}`);
    }));
  const replace = () => { form.classList.remove("hidden"); form.scrollIntoView({ behavior: "smooth", block: "center" }); form.querySelector("input").focus({ preventScroll: true }); };
  if (new URLSearchParams(location.hash.split("?")[1]).get("replace")) setTimeout(replace);
  const own = keys.filter((k) => k.accountIds.includes(id));
  const rename = input("rename");
  rename.value = a.name;
  return [
    a.status === "failed" && h("div", { className: "alert" },
      h("div", {}, h("strong", {}, "This account stopped working"), h("div", {}, a.lastError)),
      button("Replace tokens", replace, "primary")),
    card(h("div", { className: "head" }, h("div", {}, h("h2", {}, "X tokens"), h("p", { className: "desc" }, "The session cookies used to act as this account. Anyone who has them can use the account. Last status change: " + when(a.checkedAt))),
        h("div", { className: "row" },
          button("Test", async () => {
            const r = await api(path + "/test", "POST");
            flashNext(r.username ? `Working: @${r.username}` : `Test failed: ${r.error}`, r.username);
            await render();
          }),
          button("Replace tokens", replace, "secondary"))),
      secret("auth_token", dots, load("auth_token")), secret("ct0", dots, load("ct0")), secret("twid", dots, load("twid")), form),
    card(h("div", { className: "head" }, h("div", {}, h("h2", {}, "API keys"), h("p", { className: "desc" }, "Keys that can use this account, over REST and MCP.")),
        button("New key for this account", async () => { await api("/api/keys", "POST", { name: a.name, accountIds: [id] }); await render(); })),
      own.length ? own.map((k) => keyRow(k, accounts, render)) : h("div", { className: "empty" }, "No key can use this account.")),
    await usagePanel({ days: 30, account: id }),
    card(h("h2", {}, "Settings"), field("Name", rename),
      h("div", { className: "row", style: "margin-top:12px" },
        button("Rename", async () => { await api(path, "PATCH", { name: rename.value }); flashNext("Renamed.", true); await render(); }),
        button(a.enabled ? "Disable account" : "Enable account", async () => { await api(path, "PATCH", { enabled: !a.enabled }); await render(); }),
        h("span", { className: "grow" }),
        button("Delete account", async () => {
          if (!confirm(`Delete "${a.name}"? Keys that only work with this account are deleted too.`)) return;
          await api(path, "DELETE"); go("#/accounts");
        }, "destructive"))),
  ];
}

function tokenForm(submitLabel, onsubmit, withName) {
  const name = input("fName", "e.g. work");
  const auth = input("fAuth", "", true), ct0 = input("fCt0", "", true), twid = input("fTwid", "u%3D1234567890", true);
  const key = input("fKey", "auth_token=..; ct0=..; twid=..  or base64", true);
  const v = (el) => el.value.trim() || undefined;
  return h("div", {},
    h("p", { className: "desc" }, "Log in to x.com, open the dev tools (F12) > Application > Cookies > https://x.com, and copy the three values. Logging out of X in that browser ends the session."),
    withName && field("Name (optional, your username by default)", name),
    field("auth_token", auth), field("ct0", ct0), field("twid", twid),
    field("Or everything at once: cookie string or Rettiwt API_KEY", key),
    h("div", { className: "row", style: "margin-top:20px" },
      button(submitLabel, () => onsubmit({ name: v(name), auth_token: v(auth), ct0: v(ct0), twid: v(twid), api_key: v(key) }), "primary", false)));
}
