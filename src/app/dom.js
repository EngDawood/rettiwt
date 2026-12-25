// Building blocks of the pages.
export const $ = (id) => document.getElementById(id);

// Builds an element. Text is always set as text, never parsed as HTML.
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== "list") el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}
export const svg = (tag, attrs, ...children) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
};

export function msg(text, ok) {
  $("msg").textContent = text || "";
  $("msg").className = "msg" + (text ? (ok ? " ok" : " err") : "");
}

// Runs a click handler with the button disabled, showing any error.
export const button = (label, onclick, kind = "outline", small = true) =>
  h("button", {
    className: `btn btn-${kind}${small ? " btn-sm" : ""}`,
    type: "button",
    onclick: async (ev) => {
      const b = ev.currentTarget;
      b.disabled = true;
      msg();
      try { await onclick(b); } catch (e) { msg(e.message); } finally { b.disabled = false; }
    },
  }, label);

export const card = (...children) => h("section", { className: "card" }, h("div", { className: "card-content" }, ...children));
export const field = (label, input) => h("div", {}, h("label", { className: "field", htmlFor: input.id }, label), input);
export const input = (id, placeholder, mono) =>
  h("input", { id, type: "text", placeholder: placeholder || "", className: mono ? "mono" : "", autocomplete: "off", spellcheck: false });
export const when = (iso) => (iso ? new Date(iso).toLocaleString() : "never");
export const count = (n) => n.toLocaleString("en-US");

export function switchBox(checked, label, onchange) {
  return h("label", { className: "switch", title: label },
    h("input", { type: "checkbox", checked, "aria-label": label, onchange: async (ev) => {
      const box = ev.currentTarget;
      msg();
      try { await onchange(box.checked); } catch (e) { box.checked = !box.checked; msg(e.message); }
    } }),
    h("span", { className: "track" }), h("span", { className: "thumb" }));
}

export async function copy(text, b) {
  await navigator.clipboard.writeText(text);
  const label = b.textContent;
  b.textContent = "Copied";
  setTimeout(() => { b.textContent = label; }, 1500);
}

// A masked value with Show and Copy; the real one is only fetched when needed.
export function secret(label, masked, load, ...more) {
  const value = h("span", { className: "value mono" }, masked);
  const toggle = button("Show", async (b) => {
    if (b.textContent === "Hide") { value.textContent = masked; b.textContent = "Show"; return; }
    value.textContent = (await load()) || "(not set)";
    b.textContent = "Hide";
  });
  return h("div", { className: "secret" }, label && h("span", { className: "label" }, label), value, toggle,
    button("Copy", async (b) => copy(await load(), b)), ...more);
}

export function header(title, subtitle, ...actions) {
  $("title").textContent = title;
  $("subtitle").textContent = subtitle || "";
  $("headActions").replaceChildren(...actions);
}

export function table(heads, rows) {
  const cls = (i) => (i ? "num" : "");
  return h("table", {}, h("thead", {}, h("tr", {}, heads.map((t, i) => h("th", { className: cls(i) }, t)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c, i) => h("td", { className: cls(i) }, c))))));
}
