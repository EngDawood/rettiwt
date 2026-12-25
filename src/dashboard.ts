// Dashboard page. Visual design mirrors EngDawood/freecrawl:
// web/ui/styles/globals.css (shadcn neutral tokens, --radius 0.625rem,
// IBM Plex Sans Arabic), web/ui/components/ui/{card,button,input,badge,switch}.tsx
export const DASHBOARD_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>rettiwt — لوحة الحسابات</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{
  --background:oklch(0.9848 0 0);--foreground:oklch(0.145 0 0);--card:oklch(1 0 0);
  --card-foreground:oklch(0.145 0 0);--primary:oklch(0.205 0 0);--primary-foreground:oklch(0.985 0 0);
  --secondary:oklch(0.97 0 0);--secondary-foreground:oklch(0.205 0 0);
  --muted:oklch(0.97 0 0);--muted-foreground:oklch(0.556 0 0);
  --destructive:oklch(0.577 0.245 27.325);--border:oklch(0.922 0 0);--input:oklch(0.922 0 0);
  --ring:oklch(0.708 0 0);--radius:0.625rem;
}
@media (prefers-color-scheme:dark){:root{
  --background:oklch(0 0 0);--foreground:oklch(0.985 0 0);--card:oklch(0.1457 0 0);
  --card-foreground:oklch(0.985 0 0);--primary:oklch(0.985 0 0);--primary-foreground:oklch(0.205 0 0);
  --secondary:oklch(0.269 0 0);--secondary-foreground:oklch(0.985 0 0);
  --muted:oklch(0.269 0 0);--muted-foreground:oklch(0.708 0 0);
  --destructive:oklch(0.637 0.237 25.331);--border:oklch(0.269 0 0);--input:oklch(0.269 0 0);
  --ring:oklch(0.439 0 0);
}}
*{box-sizing:border-box;border-color:var(--border)}
body{margin:0;background:var(--background);color:var(--foreground);min-height:100dvh;
  font-family:"IBM Plex Sans Arabic",ui-sans-serif,system-ui,sans-serif;font-size:14px}
.wrap{max-width:880px;margin:0 auto;padding:32px 16px 64px}
header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:24px}
h1{font-size:24px;font-weight:600;letter-spacing:-.02em;margin:0}
.sub{color:var(--muted-foreground);margin-top:4px}
.card{background:var(--card);color:var(--card-foreground);border:1px solid var(--border);
  border-radius:calc(var(--radius) + 4px);box-shadow:0 1px 2px rgb(0 0 0/.05);padding:24px;margin-bottom:16px}
.card h2{font-size:16px;font-weight:600;margin:0 0 4px}
.card .desc{color:var(--muted-foreground);margin-bottom:16px}
label{display:block;font-weight:500;margin:12px 0 6px}
input{width:100%;height:36px;padding:4px 12px;border:1px solid var(--input);border-radius:calc(var(--radius) - 2px);
  background:transparent;color:inherit;font:inherit;outline:none}
input:focus-visible{border-color:var(--ring);box-shadow:0 0 0 3px color-mix(in oklch,var(--ring) 50%,transparent)}
input::placeholder{color:var(--muted-foreground)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:36px;padding:8px 16px;
  border-radius:calc(var(--radius) - 2px);border:1px solid transparent;font:inherit;font-weight:500;
  cursor:pointer;transition:all .15s;white-space:nowrap}
.btn:disabled{opacity:.5;pointer-events:none}
.btn-primary{background:var(--primary);color:var(--primary-foreground);box-shadow:0 1px 2px rgb(0 0 0/.05)}
.btn-primary:hover{opacity:.9}
.btn-secondary{background:var(--secondary);color:var(--secondary-foreground)}
.btn-secondary:hover{opacity:.8}
.btn-outline{background:transparent;border-color:var(--border)}
.btn-outline:hover{background:var(--muted)}
.btn-destructive{background:transparent;color:var(--destructive);border-color:var(--border)}
.btn-destructive:hover{background:color-mix(in oklch,var(--destructive) 10%,transparent)}
.btn-sm{height:32px;padding:4px 12px;font-size:13px}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.grow{flex:1}
.badge{display:inline-flex;align-items:center;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:500;
  background:var(--secondary);color:var(--secondary-foreground)}
.badge.on{background:oklch(0.627 0.194 149.214);color:#fff}
.badge.off{background:var(--muted);color:var(--muted-foreground)}
.acct{display:flex;align-items:center;gap:12px;padding:14px 0;border-top:1px solid var(--border)}
.acct:first-of-type{border-top:none}
.acct .meta{flex:1;min-width:0}
.acct .name{font-weight:600}
.acct .user{color:var(--muted-foreground);direction:ltr;text-align:right}
.switch{position:relative;width:36px;height:20px;flex:none;cursor:pointer}
.switch input{opacity:0;width:0;height:0;position:absolute}
.switch .track{position:absolute;inset:0;border-radius:999px;background:var(--input);transition:.15s}
.switch .thumb{position:absolute;top:2px;inset-inline-start:2px;width:16px;height:16px;border-radius:999px;
  background:var(--card);box-shadow:0 1px 2px rgb(0 0 0/.2);transition:.15s}
.switch input:checked + .track{background:var(--primary)}
.switch input:checked ~ .thumb{transform:translateX(-16px)}
.msg{border-radius:calc(var(--radius) - 2px);padding:10px 14px;margin-bottom:16px;display:none}
.msg.err{display:block;background:color-mix(in oklch,var(--destructive) 12%,transparent);color:var(--destructive)}
.msg.ok{display:block;background:color-mix(in oklch,oklch(0.627 0.194 149.214) 14%,transparent)}
.mono{font-family:ui-monospace,monospace;direction:ltr;text-align:left}
.hidden{display:none}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div><h1>rettiwt</h1><div class="sub">لوحة إدارة حسابات X والتوكنات</div></div>
    <button class="btn btn-outline btn-sm" id="logout">تسجيل خروج</button>
  </header>
  <div class="msg" id="msg"></div>

  <section class="card" id="loginCard">
    <h2>الدخول</h2>
    <div class="desc">أدخل WORKER_TOKEN. يُحفظ في جلسة المتصفح فقط (sessionStorage).</div>
    <label for="token">WORKER_TOKEN</label>
    <div class="row"><input class="grow mono" id="token" type="password" placeholder="••••••••">
    <button class="btn btn-primary" id="login">دخول</button></div>
  </section>

  <div id="main" class="hidden">
    <section class="card">
      <h2>الحسابات</h2>
      <div class="desc">الحسابات المحفوظة في KV، إضافة إلى حسابات البيئة (env) إن وجدت.</div>
      <div id="envAccounts"></div>
      <div id="accounts"></div>
    </section>

    <section class="card">
      <h2>إضافة حساب</h2>
      <div class="desc">إما auth_token + ct0 من كوكيز جلسة X، أو مفتاح Rettiwt كامل (api key / cookie string).
      الاسم اختياري: إذا تركته فارغاً يُجلب اسم المستخدم تلقائياً.</div>
      <label for="fName">الاسم (اختياري)</label>
      <input id="fName" placeholder="مثال: muse">
      <label for="fAuth">auth_token</label>
      <input id="fAuth" class="mono" autocomplete="off">
      <label for="fCt0">ct0</label>
      <input id="fCt0" class="mono" autocomplete="off">
      <label for="fKey">أو api key كامل</label>
      <input id="fKey" class="mono" autocomplete="off" placeholder="base64 cookies أو auth_token=..; ct0=..">
      <div class="row" style="margin-top:16px"><button class="btn btn-primary" id="add">إضافة الحساب</button></div>
    </section>
  </div>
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
async function load() {
  const data = await api("/api/accounts");
  $("loginCard").classList.add("hidden"); $("main").classList.remove("hidden");
  $("envAccounts").innerHTML = (data.envAccounts || []).map(a =>
    '<div class="acct"><div class="meta"><div class="name">' + esc(a.name) + '</div>' +
    '<div class="user">env: ' + esc(a.source) + '</div></div><span class="badge">env</span></div>').join("");
  $("accounts").innerHTML = (data.accounts || []).length ? data.accounts.map(a =>
    '<div class="acct" data-id="' + a.id + '"><div class="meta"><div class="name">' + esc(a.name) + '</div>' +
    '<div class="user">' + (a.username ? "@" + esc(a.username) : "لم يُجلب الاسم بعد") + '</div></div>' +
    '<span class="badge ' + (a.enabled ? "on" : "off") + '">' + (a.enabled ? "مفعّل" : "معطّل") + '</span>' +
    '<label class="switch" title="تفعيل/تعطيل"><input type="checkbox" data-act="toggle" ' + (a.enabled ? "checked" : "") +
    '><span class="track"></span><span class="thumb"></span></label>' +
    '<button class="btn btn-outline btn-sm" data-act="test">اختبار</button>' +
    '<button class="btn btn-outline btn-sm" data-act="rename">إعادة تسمية</button>' +
    '<button class="btn btn-secondary btn-sm" data-act="replace">استبدال التوكن</button>' +
    '<button class="btn btn-destructive btn-sm" data-act="delete">حذف</button></div>').join("")
    : '<div class="desc">لا حسابات محفوظة بعد.</div>';
}
$("login").onclick = async () => {
  sessionStorage.setItem("rettiwt_token", $("token").value.trim());
  try { await load(); msg("تم الدخول", true); } catch (e) { msg(e.message); }
};
$("logout").onclick = () => { sessionStorage.removeItem("rettiwt_token"); location.reload(); };
$("add").onclick = async () => {
  $("add").disabled = true;
  try {
    const r = await api("/api/accounts", { method: "POST", body: JSON.stringify({
      name: $("fName").value.trim() || undefined,
      auth_token: $("fAuth").value.trim() || undefined,
      ct0: $("fCt0").value.trim() || undefined,
      api_key: $("fKey").value.trim() || undefined }) });
    msg(r.fetchError ? "أُضيف الحساب، لكن جلب الاسم فشل: " + r.fetchError
                     : "أُضيف الحساب: " + r.account.name, !r.fetchError);
    $("fName").value = $("fAuth").value = $("fCt0").value = $("fKey").value = "";
    await load();
  } catch (e) { msg(e.message); } finally { $("add").disabled = false; }
};
$("accounts").onclick = async (ev) => {
  const btn = ev.target.closest("[data-act]"); if (!btn) return;
  const id = ev.target.closest(".acct").dataset.id, act = btn.dataset.act;
  try {
    if (act === "toggle") await api("/api/accounts/" + id, { method: "PATCH",
      body: JSON.stringify({ enabled: btn.checked }) });
    else if (act === "delete") { if (!confirm("حذف هذا الحساب نهائياً؟")) return;
      await api("/api/accounts/" + id, { method: "DELETE" }); }
    else if (act === "rename") { const name = prompt("الاسم الجديد:"); if (!name) return;
      await api("/api/accounts/" + id, { method: "PATCH", body: JSON.stringify({ name }) }); }
    else if (act === "replace") {
      const auth = prompt("auth_token الجديد (اتركه فارغاً لإدخال api key كامل):");
      const body = auth ? { auth_token: auth, ct0: prompt("ct0 الجديد:") || undefined }
                        : { api_key: prompt("api key الكامل:") || undefined };
      if (!body.auth_token && !body.api_key) return;
      const r = await api("/api/accounts/" + id, { method: "PATCH", body: JSON.stringify(body) });
      msg(r.fetchError ? "استُبدل التوكن، وجلب الاسم فشل: " + r.fetchError : "استُبدل التوكن", !r.fetchError);
    }
    else if (act === "test") { const r = await api("/api/accounts/" + id + "/test", { method: "POST" });
      msg(r.username ? "الحساب يعمل: @" + r.username : "فشل الاختبار: " + (r.error || ""), !!r.username); }
    await load();
  } catch (e) { msg(e.message); await load().catch(() => {}); }
};
if (token()) load().catch(() => {});
</script>
</body>
</html>`;
