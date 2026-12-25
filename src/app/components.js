// Pieces used by more than one page.
import { api } from "./api.js";
import { button, copy, count, h, msg, secret, switchBox, when } from "./dom.js";
import { go } from "./router.js";

export const statusBadge = (a) =>
  !a.enabled ? h("span", { className: "badge" }, "Disabled")
  : a.status === "failed" ? h("span", { className: "badge bad" }, "Tokens failed")
  : a.status === "ok" ? h("span", { className: "badge on" }, "Working")
  : h("span", { className: "badge outline" }, "Not tested");

export function mcpConfig(token) {
  return JSON.stringify({ mcpServers: { rettiwt: { url: location.origin + "/mcp", headers: { Authorization: "Bearer " + token } } } }, null, 2);
}

export function keyRow(k, accounts, reload) {
  const load = async () => (await api(`/api/keys/${k.id}/token`)).token;
  const names = k.accountIds.map((id) => accounts.find((a) => a.id === id)).filter(Boolean);
  return h("div", { className: "key" },
    h("div", { className: "row" },
      h("strong", {}, k.name),
      ...names.map((a) => h("span", { className: "badge outline" }, a.name)),
      !k.enabled && h("span", { className: "badge" }, "Disabled"),
      h("span", { className: "grow" }),
      switchBox(k.enabled, `Enable ${k.name}`, async (enabled) => { await api(`/api/keys/${k.id}`, "PATCH", { enabled }); reload(); })),
    secret(null, k.token || "cannot be decrypted; regenerate it", load,
      button("Copy MCP config", async (b) => copy(mcpConfig(await load()), b))),
    h("div", { className: "row", style: "margin-top:8px" },
      h("span", { className: "desc grow" }, `${count(k.requests30d)} requests in 30 days, ${count(k.errors30d)} failed. Last used: ${when(k.lastUsedAt)}`),
      button("Usage", () => go(`#/usage?key=${k.id}`), "ghost"),
      button("Edit", () => go(`#/keys/${k.id}`), "ghost"),
      button("Regenerate", async () => {
        if (!confirm(`Replace the key "${k.name}"? The current one stops working right away.`)) return;
        await api(`/api/keys/${k.id}/regenerate`, "POST"); await reload(); msg("New key created. Update the apps that used the old one.", true);
      }, "ghost"),
      button("Delete", async () => {
        if (!confirm(`Delete the key "${k.name}"? Apps using it stop working.`)) return;
        await api(`/api/keys/${k.id}`, "DELETE"); reload();
      }, "destructive")));
}
