import { api, onLoggedOut } from "./api.js";
import { $, msg } from "./dom.js";
import { showLogin, start } from "./login.js";
import { defineViews, go, render } from "./router.js";
import { accounts } from "./views/accounts.js";
import { mcp, routes } from "./views/help.js";
import { keys } from "./views/keys.js";
import { usage } from "./views/usage.js";

defineViews({ accounts, keys, usage, mcp, routes });
onLoggedOut(showLogin);

$("nav").onclick = (ev) => { const b = ev.target.closest("[data-view]"); if (b) go("#/" + b.dataset.view); };
$("logout").onclick = async () => { await api("/auth/logout", "POST").catch(() => {}); start(); };
$("collapse").onclick = () => $("shell").classList.toggle("collapsed");
const applyTheme = (t) => { document.documentElement.classList.toggle("dark", t === "dark"); localStorage.setItem("rettiwt_theme", t); };
applyTheme(localStorage.getItem("rettiwt_theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
$("theme").onclick = () => applyTheme(document.documentElement.classList.contains("dark") ? "light" : "dark");
sessionStorage.removeItem("rettiwt_token"); // older versions kept the token here
addEventListener("hashchange", () => { msg(); render(); });
start();
