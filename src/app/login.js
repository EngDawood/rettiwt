import { api } from "./api.js";
import { $, button, card, h, header, msg } from "./dom.js";
import { render, setLoggedIn } from "./router.js";

export async function showLogin() {
  setLoggedIn(false);
  $("nav").classList.add("hidden");
  $("logout").classList.add("hidden");
  header("Log in", "Manage your X accounts, API keys and usage.");
  const session = await fetch("/auth/session").then((r) => r.json());
  const byToken = () => {
    const token = h("input", { id: "token", type: "password", className: "mono grow", autocomplete: "current-password" });
    const submit = button("Log in", async () => { await api("/auth/token", "POST", { token: token.value }); start(); }, "primary", false);
    token.onkeydown = (ev) => { if (ev.key === "Enter") submit.click(); };
    return card(h("h2", {}, `Log in with ${session.tokenName}`),
      h("p", { className: "desc" }, `Paste the worker's ${session.tokenName} secret.`),
      h("label", { className: "field", htmlFor: "token" }, session.tokenName),
      h("div", { className: "row" }, token, submit),
      session.email && h("p", {}, h("button", { className: "link", type: "button", onclick: () => $("view").replaceChildren(byEmail()) }, "Use email instead")));
  };
  const byEmail = () => {
    const box = h("div", {});
    const send = button("Email me a code", async () => {
      const { id } = await api("/auth/email", "POST");
      const code = h("input", { id: "code", type: "text", className: "mono", inputMode: "numeric", autocomplete: "one-time-code", placeholder: "8 digits", style: "max-width:200px" });
      const submit = button("Log in", async () => { await api("/auth/verify", "POST", { id, code: code.value }); start(); }, "primary", false);
      code.onkeydown = (ev) => { if (ev.key === "Enter") submit.click(); };
      box.replaceChildren(h("label", { className: "field", htmlFor: "code" }, `Code sent to ${session.email}`),
        h("div", { className: "row" }, code, submit, button("Start again", () => $("view").replaceChildren(byEmail()), "ghost", false)));
      code.focus();
    }, "primary", false);
    box.append(h("div", { className: "row", style: "margin-top:16px" }, send));
    return card(h("h2", {}, "Log in by email"),
      h("p", { className: "desc" }, `We send a one-time code to ${session.email}. It works for 10 minutes, in this browser only.`),
      box,
      h("p", {}, h("button", { className: "link", type: "button", onclick: () => $("view").replaceChildren(byToken()) }, `Use ${session.tokenName} instead`)));
  };
  $("view").replaceChildren(session.email ? byEmail() : byToken());
}

export async function start() {
  msg();
  if (!(await fetch("/auth/session").then((r) => r.json())).loggedIn) return showLogin();
  setLoggedIn(true);
  $("nav").classList.remove("hidden");
  $("logout").classList.remove("hidden");
  render();
}
