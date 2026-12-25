import { api } from "../api.js";
import { mcpConfig } from "../components.js";
import { card, h, header } from "../dom.js";

export function mcp() {
  header("MCP", "Use rettiwt from any MCP client.");
  return [card(h("h2", {}, "MCP server"),
    h("p", { className: "desc" }, "Streamable HTTP endpoint. Use an API key to give a client only some accounts, or RETTIWT_API for all of them. On the API keys page, “Copy MCP config” gives you this with the key filled in."),
    h("pre", {}, mcpConfig("<API key>")),
    h("p", { className: "desc" }, "Clients that cannot send headers can use /mcp?token=<API key>. URLs end up in logs, so prefer the header and never put RETTIWT_API in one."))];
}

export async function routes() {
  header("API routes", "REST reference for this worker.");
  const { routes } = await api("/api");
  return [card(h("p", { className: "desc" }, "Send Authorization: Bearer <API key or RETTIWT_API>. Choose an account with the X-Account header or ?account=."), h("pre", {}, routes.join("\n")))];
}
