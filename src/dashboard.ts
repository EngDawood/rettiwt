// Dashboard page: faithful replica of the freecrawl web dashboard
// (~/workspace/repos/freecrawl/web): shell from
// web/components/layout/dashboard-shell.tsx (SidebarProvider inset variant,
// AppSidebar collapsible, SidebarInset, SiteHeader with theme toggle),
// sidebar from web/components/sidebar/{app-sidebar,nav-main}.tsx, nav from
// web/lib/navigation-config.ts, page header/container from
// web/components/page-elements.tsx, accounts table modeled on
// web/components/api-keys/{api-keys-page-client,api-keys-table}.tsx,
// tokens from web/ui/styles/globals.css, Geist font from web/app/layout.tsx,
// wordmark from web/components/freecrawl-logo.tsx.
export const DASHBOARD_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>rettiwt — Accounts</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
/* Tokens copied from freecrawl/web/ui/styles/globals.css */
:root{
  --background:oklch(0.9848 0 0);--foreground:oklch(0.145 0 0);--card:oklch(1 0 0);
  --card-foreground:oklch(0.145 0 0);--primary:oklch(0.205 0 0);--primary-foreground:oklch(0.985 0 0);
  --secondary:oklch(0.97 0 0);--secondary-foreground:oklch(0.205 0 0);
  --muted:oklch(0.97 0 0);--muted-foreground:oklch(0.556 0 0);
  --accent:oklch(0.97 0 0);--accent-foreground:oklch(0.205 0 0);
  --destructive:oklch(0.577 0.245 27.325);--border:oklch(0.922 0 0);--input:oklch(0.922 0 0);
  --ring:oklch(0.708 0 0);--radius:0.625rem;
  --sidebar:oklch(0.985 0 0);--sidebar-foreground:oklch(0.145 0 0);
  --sidebar-accent:oklch(0.97 0 0);--sidebar-accent-foreground:oklch(0.205 0 0);
  --sidebar-border:oklch(0.922 0 0);
}
html.dark{
  --background:oklch(0 0 0);--foreground:oklch(0.985 0 0);--card:oklch(0.1457 0 0);
  --card-foreground:oklch(0.985 0 0);--primary:oklch(0.985 0 0);--primary-foreground:oklch(0.205 0 0);
  --secondary:oklch(0.269 0 0);--secondary-foreground:oklch(0.985 0 0);
  --muted:oklch(0.269 0 0);--muted-foreground:oklch(0.708 0 0);
  --accent:oklch(0.269 0 0);--accent-foreground:oklch(0.985 0 0);
  --destructive:oklch(0.637 0.237 25.331);--border:oklch(0.269 0 0);--input:oklch(0.269 0 0);
  --ring:oklch(0.439 0 0);
  --sidebar:oklch(0 0 0);--sidebar-foreground:oklch(0.985 0 0);
  --sidebar-accent:oklch(0.269 0 0);--sidebar-accent-foreground:oklch(0.985 0 0);
  --sidebar-border:oklch(0.269 0 0);
}
*{box-sizing:border-box;border-color:var(--border)}
body{margin:0;color:var(--foreground);font-size:14px;
  font-family:"Geist",ui-sans-serif,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
/* SidebarProvider wrapper: has-data-[variant=inset]:bg-sidebar */
.shell{display:flex;min-height:100svh;width:100%;background:var(--sidebar)}
/* AppSidebar */
.sidebar{width:16rem;flex:none;display:flex;flex-direction:column;height:100svh;position:sticky;top:0;
  background:var(--sidebar);color:var(--sidebar-foreground);transition:width .2s ease-in-out}
.shell.collapsed .sidebar{width:calc(3rem + 1rem)}
.sidebar-header{display:flex;height:4rem;flex:none;align-items:center;gap:8px;padding:8px;
  border-bottom:1px solid var(--sidebar-border)}
.logo{font-weight:600;font-size:16px;letter-spacing:-.05em;padding:6px;white-space:nowrap}
.sidebar-content{flex:1;overflow-y:auto;padding-top:8px}
.sidebar-group{padding:8px}
.sidebar-group-label{padding:8px;font-size:12px;font-weight:500;color:color-mix(in oklch,var(--sidebar-foreground) 70%,transparent)}
.menu{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.menu-btn{display:flex;width:100%;align-items:center;gap:8px;overflow:hidden;border-radius:6px;padding:8px;
  text-align:left;font:inherit;font-size:14px;color:inherit;background:none;border:none;cursor:pointer;white-space:nowrap}
.menu-btn svg{width:16px;height:16px;flex:none}
.menu-btn:hover{background:var(--sidebar-accent);color:var(--sidebar-accent-foreground)}
.menu-btn.active{background:var(--sidebar-accent);color:var(--sidebar-accent-foreground);font-weight:500}
.shell.collapsed .menu-btn span,.shell.collapsed .logo,.shell.collapsed .sidebar-group-label{display:none}
.sidebar-footer{padding:8px;border-top:1px solid var(--sidebar-border)}
/* SidebarInset */
.inset{position:relative;display:flex;flex:1;flex-direction:column;min-width:0;background:var(--background);
  margin:8px;margin-left:0;border-radius:12px;box-shadow:0 1px 2px rgb(0 0 0/.05);overflow:hidden}
/* SiteHeader */
.site-header{z-index:50;height:4rem;flex:none;border-bottom:1px solid var(--border);background:var(--background);
  padding:0 16px;display:flex;align-items:center;gap:8px}
.site-header .spacer{margin-left:auto;display:flex;align-items:center;gap:4px}
.icon-btn{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:6px;
  border:none;background:none;color:var(--muted-foreground);cursor:pointer;font:inherit}
.icon-btn:hover{background:var(--accent);color:var(--foreground)}
.icon-btn svg{width:18px;height:18px}
.sep-v{width:1px;height:16px;background:var(--border);margin:0 4px}
.header-logo{display:none;font-weight:600;font-size:16px;letter-spacing:-.05em}
.content{overflow-y:auto;flex:1}
/* PageHeader + PageContainer (components/page-elements.tsx) */
.page-header{margin-bottom:40px;border-bottom:1px solid var(--border);padding:40px 0}
.container{max-width:80rem;margin:0 auto;padding:0 24px}
.page-header .container{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
.page-header h1{font-size:30px;font-weight:600;margin:0;letter-spacing:-.01em}
.page-header p{color:var(--muted-foreground);margin:4px 0 0}
.page{padding-bottom:40px;display:flex;flex-direction:column;gap:24px}
.desc{color:var(--muted-foreground);font-size:14px;margin:0}
/* Card / Table / Badge / Button / Input (ui/components/ui) */
.card{background:var(--card);color:var(--card-foreground);border:1px solid var(--border);
  border-radius:calc(var(--radius) + 4px);box-shadow:0 1px 2px rgb(0 0 0/.05)}
.card-content{padding:24px;overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:14px}
th{text-align:left;font-weight:500;color:var(--muted-foreground);padding:10px 12px;border-bottom:1px solid var(--border);white-space:nowrap}
td{padding:12px;border-bottom:1px solid var(--border);vertical-align:middle}
tr:last-child td{border-bottom:none}
.badge{display:inline-flex;align-items:center;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:500;
  background:var(--secondary);color:var(--secondary-foreground);border:1px solid transparent}
.badge.outline{background:transparent;border-color:var(--border);color:var(--foreground)}
.badge.on{background:oklch(0.627 0.194 149.214);color:#fff}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:36px;padding:8px 16px;
  border-radius:calc(var(--radius) - 2px);border:1px solid transparent;font:inherit;font-weight:500;
  cursor:pointer;transition:all .15s;white-space:nowrap;background:none;color:inherit}
.btn:disabled{opacity:.5;pointer-events:none}
.btn-primary{background:var(--primary);color:var(--primary-foreground);box-shadow:0 1px 2px rgb(0 0 0/.05)}
.btn-primary:hover{opacity:.9}
.btn-secondary{background:var(--secondary);color:var(--secondary-foreground)}
.btn-outline{border-color:var(--border);background:transparent}
.btn-outline:hover{background:var(--muted)}
.btn-ghost:hover{background:var(--muted)}
.btn-destructive{color:var(--destructive);border-color:var(--border)}
.btn-destructive:hover{background:color-mix(in oklch,var(--destructive) 10%,transparent)}
.btn-sm{height:32px;padding:4px 12px;font-size:13px}
label.field{display:block;font-weight:500;margin:16px 0 6px}
input[type=text],input[type=password]{width:100%;height:36px;padding:4px 12px;border:1px solid var(--input);
  border-radius:calc(var(--radius) - 2px);background:transparent;color:inherit;font:inherit;outline:none}
input:focus-visible{border-color:var(--ring);box-shadow:0 0 0 3px color-mix(in oklch,var(--ring) 50%,transparent)}
input::placeholder{color:var(--muted-foreground)}
.mono{font-family:"Geist Mono",ui-monospace,monospace}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.grow{flex:1}
.switch{position:relative;width:36px;height:20px;flex:none;cursor:pointer;display:inline-block;vertical-align:middle}
.switch input{opacity:0;width:0;height:0;position:absolute}
.switch .track{position:absolute;inset:0;border-radius:999px;background:var(--input);transition:.15s}
.switch .thumb{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:999px;
  background:var(--card);box-shadow:0 1px 2px rgb(0 0 0/.2);transition:.15s}
.switch input:checked + .track{background:var(--primary)}
.switch input:checked ~ .thumb{transform:translateX(16px)}
.msg{border-radius:calc(var(--radius) - 2px);padding:10px 14px;display:none}
.msg.err{display:block;background:color-mix(in oklch,var(--destructive) 12%,transparent);color:var(--destructive)}
.msg.ok{display:block;background:color-mix(in oklch,oklch(0.627 0.194 149.214) 14%,transparent)}
.hidden{display:none!important}
.empty{padding:32px 0;text-align:center;color:var(--muted-foreground)}
code{font-family:"Geist Mono",ui-monospace,monospace;font-size:13px;background:var(--muted);
  padding:2px 6px;border-radius:6px}
pre{background:var(--muted);border:1px solid var(--border);border-radius:calc(var(--radius) - 2px);
  padding:16px;overflow-x:auto;font-family:"Geist Mono",ui-monospace,monospace;font-size:13px}
@media (max-width:768px){
  .sidebar{display:none}.inset{margin:0;border-radius:0}.header-logo{display:block}
  .page-header{padding:32px 0;margin-bottom:32px}.page-header h1{font-size:24px}
}
</style>
</head>
<body>
<div class="shell" id="shell">
  <!-- AppSidebar (web/components/sidebar/app-sidebar.tsx) -->
  <aside class="sidebar">
    <div class="sidebar-header"><span class="logo">rettiwt</span></div>
    <div class="sidebar-content">
      <div class="sidebar-group">
        <div class="sidebar-group-label">Playground</div>
        <ul class="menu" id="nav">
          <li><button class="menu-btn active" data-section="accounts">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h6v8H4z"/><path d="M4 16h6v4H4z"/><path d="M14 12h6v8h-6z"/><path d="M14 4h6v4h-6z"/></svg>
            <span>Accounts</span></button></li>
          <li><button class="menu-btn" data-section="add">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
            <span>Add account</span></button></li>
          <li><button class="menu-btn" data-section="mcp">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7V3"/><path d="M15 7V3"/><path d="M6 7h12v4a6 6 0 0 1-12 0z"/><path d="M12 17v4"/></svg>
            <span>MCP</span></button></li>
          <li><button class="menu-btn" data-section="api">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19a9 9 0 0 1 9 0 9 9 0 0 1 9 0"/><path d="M3 6a9 9 0 0 1 9 0 9 9 0 0 1 9 0"/><path d="M3 6v13"/><path d="M12 6v13"/><path d="M21 6v13"/></svg>
            <span>API routes</span></button></li>
        </ul>
      </div>
    </div>
    <div class="sidebar-footer">
      <ul class="menu"><li><button class="menu-btn" id="logout">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-2"/><path d="M9 12h12l-3-3"/><path d="M18 15l3-3"/></svg>
        <span>Log out</span></button></li></ul>
    </div>
  </aside>

  <!-- SidebarInset -->
  <main class="inset">
    <!-- SiteHeader -->
    <header class="site-header">
      <button class="icon-btn" id="collapse" title="Toggle sidebar">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>
      </button>
      <span class="header-logo">rettiwt</span>
      <div class="spacer">
        <button class="icon-btn" id="theme" title="Toggle theme">
          <svg id="themeIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/></svg>
        </button>
        <span class="sep-v"></span>
        <a class="icon-btn" href="https://github.com/EngDawood/rettiwt" target="_blank" rel="noopener" title="GitHub">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34a2.65 2.65 0 0 0-1.11-1.46c-.91-.62.07-.61.07-.61a2.1 2.1 0 0 1 1.53 1 2.13 2.13 0 0 0 2.91.83 2.14 2.14 0 0 1 .63-1.33c-2.22-.25-4.55-1.11-4.55-4.94a3.85 3.85 0 0 1 1-2.67 3.58 3.58 0 0 1 .1-2.64s.84-.27 2.75 1a9.4 9.4 0 0 1 5 0c1.91-1.3 2.75-1 2.75-1a3.58 3.58 0 0 1 .1 2.64 3.85 3.85 0 0 1 1 2.67c0 3.84-2.34 4.68-4.57 4.93a2.4 2.4 0 0 1 .69 1.87V21c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/></svg>
        </a>
      </div>
    </header>

    <div class="content">
      <div class="page-header"><div class="container">
        <div><h1 id="pageTitle">Your Accounts</h1>
        <p id="pageDesc">Manage your X accounts and session tokens for rettiwt services.</p></div>
        <button class="btn btn-primary hidden" id="newAccount">New Account</button>
      </div></div>

      <div class="container page">
        <div class="msg" id="msg"></div>

        <section class="card" id="loginCard"><div class="card-content">
          <h2 style="margin:0 0 4px;font-size:16px;font-weight:600">Log in</h2>
          <p class="desc">Enter WORKER_TOKEN (the dashboard password). It is kept in this browser session only (sessionStorage).</p>
          <label class="field" for="token">WORKER_TOKEN</label>
          <div class="row"><input class="grow mono" id="token" type="password" placeholder="••••••••">
          <button class="btn btn-primary" id="login">Log in</button></div>
        </div></section>

        <div id="main" class="hidden">
          <section data-panel="accounts">
            <p class="desc" style="margin-bottom:16px">Accounts are used to authenticate rettiwt with X. Keep your tokens secure and never share them publicly.</p>
            <div class="card"><div class="card-content" id="accountsWrap"></div></div>
          </section>

          <section data-panel="add" class="hidden">
            <div class="card"><div class="card-content">
              <h2 style="margin:0 0 4px;font-size:16px;font-weight:600">Add account</h2>
              <p class="desc">Either auth_token + ct0 + twid from your X session cookies (dev tools &gt; Application &gt; Cookies &gt; https://x.com), or a full Rettiwt api key / cookie string.
              Name is optional: leave it empty and the username is fetched automatically.</p>
              <label class="field" for="fName">Name (optional)</label>
              <input id="fName" type="text" placeholder="e.g. muse">
              <label class="field" for="fAuth">auth_token</label>
              <input id="fAuth" type="text" class="mono" autocomplete="off">
              <label class="field" for="fCt0">ct0</label>
              <input id="fCt0" type="text" class="mono" autocomplete="off">
              <label class="field" for="fTwid">twid</label>
              <input id="fTwid" type="text" class="mono" autocomplete="off" placeholder="u%3D1234567890">
              <label class="field" for="fKey">Or full api key</label>
              <input id="fKey" type="text" class="mono" autocomplete="off" placeholder="base64 cookies or auth_token=..; ct0=..; twid=..">
              <div class="row" style="margin-top:20px"><button class="btn btn-primary" id="add">Add account</button></div>
            </div></div>
          </section>

          <section data-panel="mcp" class="hidden">
            <div class="card"><div class="card-content">
              <h2 style="margin:0 0 4px;font-size:16px;font-weight:600">MCP server</h2>
              <p class="desc">Streamable HTTP MCP endpoint, authenticated with a bearer token (RETTIWT_API).</p>
              <pre id="mcpConfig"></pre>
              <p class="desc">Tools: x_accounts_list, x_me, x_user, x_search, x_home_recommended, x_home_followed,
              x_timeline, x_bookmarks, x_dm_inbox, x_post, x_like, x_retweet, x_follow, x_unfollow.
              Every tool accepts an optional <code>account</code> name.</p>
            </div></div>
          </section>

          <section data-panel="api" class="hidden">
            <div class="card"><div class="card-content">
              <h2 style="margin:0 0 4px;font-size:16px;font-weight:600">API routes</h2>
              <p class="desc">REST routes need <code>Authorization: Bearer RETTIWT_API</code>.
              Select an account with the <code>X-Account</code> header or <code>?account=</code>.</p>
              <pre id="routes"></pre>
            </div></div>
          </section>
        </div>
      </div>
    </div>
  </main>
</div>
<script>
const $ = (id) => document.getElementById(id);
const msg = (text, ok) => { const m = $("msg"); m.textContent = text; m.className = "msg " + (ok ? "ok" : "err"); };
const token = () => sessionStorage.getItem("rettiwt_token") || "";
async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { "content-type": "application/json",
    authorization: "Bearer " + token(), ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
  return data;
}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

// theme (freecrawl ThemeToggle)
const applyTheme = (t) => { document.documentElement.classList.toggle("dark", t === "dark"); localStorage.setItem("rettiwt_theme", t); };
applyTheme(localStorage.getItem("rettiwt_theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
$("theme").onclick = () => applyTheme(document.documentElement.classList.contains("dark") ? "light" : "dark");
$("collapse").onclick = () => $("shell").classList.toggle("collapsed");

// nav sections
const TITLES = { accounts: ["Your Accounts", "Manage your X accounts and session tokens for rettiwt services."],
  add: ["Add account", "Connect an X session to rettiwt."],
  mcp: ["MCP", "Use rettiwt from any MCP client."],
  api: ["API routes", "REST reference for this worker."] };
function show(section) {
  document.querySelectorAll("#nav .menu-btn").forEach(b => b.classList.toggle("active", b.dataset.section === section));
  document.querySelectorAll("[data-panel]").forEach(p => p.classList.toggle("hidden", p.dataset.panel !== section));
  $("pageTitle").textContent = TITLES[section][0]; $("pageDesc").textContent = TITLES[section][1];
  $("newAccount").classList.toggle("hidden", section !== "accounts" || $("main").classList.contains("hidden"));
}
$("nav").onclick = (ev) => { const b = ev.target.closest("[data-section]"); if (b) show(b.dataset.section); };
$("newAccount").onclick = () => show("add");
$("mcpConfig").textContent = JSON.stringify({ mcpServers: { rettiwt: {
  url: location.origin + "/mcp", headers: { Authorization: "Bearer <RETTIWT_API>" } } } }, null, 2);
fetch("/api").then(r => r.json()).then(d => { $("routes").textContent = (d.routes || []).join("\\n"); }).catch(() => {});

async function load() {
  const data = await api("/api/accounts");
  $("loginCard").classList.add("hidden"); $("main").classList.remove("hidden");
  const envRows = (data.envAccounts || []).map(a =>
    "<tr><td><strong>" + esc(a.name) + '</strong></td><td><span class="badge outline">env</span></td>' +
    "<td class='mono'>" + esc(a.source) + "</td><td></td><td></td></tr>").join("");
  const rows = (data.accounts || []).map(a =>
    '<tr data-id="' + a.id + '"><td><strong>' + esc(a.name) + "</strong></td>" +
    "<td>" + (a.username ? "@" + esc(a.username) : '<span class="desc">not fetched yet</span>') + "</td>" +
    '<td><span class="badge ' + (a.enabled ? "on" : "") + '">' + (a.enabled ? "Enabled" : "Disabled") + "</span></td>" +
    '<td><label class="switch" title="Enable/disable"><input type="checkbox" data-act="toggle" ' +
      (a.enabled ? "checked" : "") + '><span class="track"></span><span class="thumb"></span></label></td>' +
    '<td><div class="row" style="justify-content:flex-end">' +
    '<button class="btn btn-outline btn-sm" data-act="test">Test</button>' +
    '<button class="btn btn-outline btn-sm" data-act="rename">Rename</button>' +
    '<button class="btn btn-secondary btn-sm" data-act="replace">Replace token</button>' +
    '<button class="btn btn-destructive btn-sm" data-act="delete">Delete</button></div></td></tr>').join("");
  $("accountsWrap").innerHTML = (envRows || rows)
    ? "<table><thead><tr><th>Name</th><th>Username</th><th>Status</th><th>Enabled</th><th></th></tr></thead><tbody>"
      + envRows + rows + "</tbody></table>"
    : '<div class="empty">No accounts found. Add your first account to get started.</div>';
  show(document.querySelector("#nav .menu-btn.active")?.dataset.section || "accounts");
}
$("login").onclick = async () => {
  sessionStorage.setItem("rettiwt_token", $("token").value.trim());
  try { await load(); msg("Logged in", true); } catch (e) { msg(e.message); }
};
$("logout").onclick = () => { sessionStorage.removeItem("rettiwt_token"); location.reload(); };
$("add").onclick = async () => {
  $("add").disabled = true;
  try {
    const r = await api("/api/accounts", { method: "POST", body: JSON.stringify({
      name: $("fName").value.trim() || undefined,
      auth_token: $("fAuth").value.trim() || undefined,
      ct0: $("fCt0").value.trim() || undefined,
      twid: $("fTwid").value.trim() || undefined,
      api_key: $("fKey").value.trim() || undefined }) });
    msg(r.fetchError ? "Account added, but fetching the username failed: " + r.fetchError
                     : "Account added: " + r.account.name, !r.fetchError);
    $("fName").value = $("fAuth").value = $("fCt0").value = $("fTwid").value = $("fKey").value = "";
    await load(); show("accounts");
  } catch (e) { msg(e.message); } finally { $("add").disabled = false; }
};
$("accountsWrap").onclick = async (ev) => {
  const btn = ev.target.closest("[data-act]"); if (!btn) return;
  const id = ev.target.closest("tr").dataset.id, act = btn.dataset.act;
  try {
    if (act === "toggle") await api("/api/accounts/" + id, { method: "PATCH",
      body: JSON.stringify({ enabled: btn.checked }) });
    else if (act === "delete") { if (!confirm("Delete this account permanently?")) return;
      await api("/api/accounts/" + id, { method: "DELETE" }); }
    else if (act === "rename") { const name = prompt("New name:"); if (!name) return;
      await api("/api/accounts/" + id, { method: "PATCH", body: JSON.stringify({ name }) }); }
    else if (act === "replace") {
      const auth = prompt("New auth_token (leave empty to enter a full api key):");
      const body = auth ? { auth_token: auth, ct0: prompt("New ct0:") || undefined, twid: prompt("New twid (u%3D...):") || undefined }
                        : { api_key: prompt("Full api key:") || undefined };
      if (!body.auth_token && !body.api_key) return;
      const r = await api("/api/accounts/" + id, { method: "PATCH", body: JSON.stringify(body) });
      msg(r.fetchError ? "Token replaced, fetching the username failed: " + r.fetchError : "Token replaced", !r.fetchError);
    }
    else if (act === "test") { const r = await api("/api/accounts/" + id + "/test", { method: "POST" });
      msg(r.username ? "Account works: @" + r.username : "Test failed: " + (r.error || ""), !!r.username); }
    await load();
  } catch (e) { msg(e.message); await load().catch(() => {}); }
};
if (token()) load().catch(() => {});
</script>
</body>
</html>`;
