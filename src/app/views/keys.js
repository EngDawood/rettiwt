import { api } from "../api.js";
import { keyRow, statusBadge } from "../components.js";
import { button, card, field, h, header, input } from "../dom.js";
import { flashNext, go, render } from "../router.js";

export async function keys(id) {
  if (id) return key(id);
  header("API keys", "Each key works only with the accounts you choose. RETTIWT_API works with everything.",
    button("New API key", () => go("#/keys/new"), "primary", false));
  const [{ keys }, { accounts }] = await Promise.all([api("/api/keys"), api("/api/accounts")]);
  if (!keys.length) return [card(h("div", { className: "empty" }, "No API keys yet."))];
  return [card(...keys.map((k) => keyRow(k, accounts, render)))];
}

async function key(id) {
  const [{ keys }, { accounts }] = await Promise.all([api("/api/keys"), api("/api/accounts")]);
  const key = keys.find((k) => k.id === id);
  if (id !== "new" && !key) throw new Error("API key not found");
  header(key ? `Edit ${key.name}` : "New API key", "Choose the accounts this key can use.");
  if (!accounts.length) return [card(h("div", { className: "empty" }, "Add an account first."))];
  const name = input("keyName", "e.g. phone app");
  name.value = key ? key.name : "";
  // The key's own order first: its first account is the default one.
  const ids = key ? key.accountIds : [];
  const sorted = [...ids.map((i) => accounts.find((a) => a.id === i)).filter(Boolean), ...accounts.filter((a) => !ids.includes(a.id))];
  const boxes = sorted.map((a) => h("input", { type: "checkbox", value: a.id, checked: ids.includes(a.id) }));
  return [card(field("Name", name), h("div", { className: "field", style: "font-weight:500;margin:16px 0 6px" }, "Accounts"),
    h("div", { className: "checks" }, sorted.map((a, i) => h("label", {}, boxes[i], a.name, a.username && h("span", { className: "desc" }, "@" + a.username), statusBadge(a)))),
    h("p", { className: "desc" }, "Requests that name no account use the first one ticked. Others need the X-Account header, ?account= or the MCP account parameter."),
    h("div", { className: "row", style: "margin-top:20px" },
      button(key ? "Save" : "Create key", async () => {
        const body = { name: name.value, accountIds: boxes.filter((b) => b.checked).map((b) => b.value) };
        await api(key ? `/api/keys/${id}` : "/api/keys", key ? "PATCH" : "POST", body);
        flashNext(key ? "Saved." : `API key "${body.name}" created.`, true);
        go("#/keys");
      }, "primary", false),
      button("Cancel", () => go("#/keys"), "ghost", false)))];
}
