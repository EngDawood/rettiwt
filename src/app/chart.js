import { count, h, svg } from "./dom.js";

// Requests per day, stacked: successful below, failed on top.
export function usageChart(days) {
  const W = 800, H = 200, left = 36, bottom = 22, top = 8;
  const max = Math.max(...days.map((d) => d.ok + d.errors));
  // Whole-number ticks: requests cannot be fractions.
  const step = [1, 2, 5].flatMap((m) => [0, 1, 2, 3, 4, 5, 6].map((p) => m * 10 ** p)).sort((a, b) => a - b).find((s) => s * 4 >= max) || 1;
  const ceil = Math.max(1, Math.ceil(max / step)) * step;
  const y = (n) => top + (H - top - bottom) * (1 - n / ceil);
  const slot = (W - left) / days.length, bar = Math.min(24, slot * 0.7);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Requests per day" });
  for (let n = 0; n <= ceil; n += step) {
    root.append(svg("line", { class: "grid", x1: left, x2: W, y1: y(n), y2: y(n) }),
      svg("text", { x: left - 8, y: y(n) + 4, "text-anchor": "end" }, count(n)));
  }
  const tip = h("div", { className: "tip hidden" });
  const box = h("div", { className: "chart" }, root, tip);
  // Rounded at the top end only, square where it meets the bar below or the axis.
  const block = (cls, x, from, to, round) => {
    const r = round ? Math.min(4, bar / 2, from - to) : 0;
    return svg("path", { class: cls, d: `M${x} ${from}V${to + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${from}z` });
  };
  days.forEach((d, i) => {
    const x0 = left + i * slot, x = x0 + (slot - bar) / 2, total = d.ok + d.errors;
    const g = svg("g", { class: "day" });
    if (d.ok) g.append(block("ok", x, y(0), y(d.ok), !d.errors));
    if (d.errors) {
      const gap = d.ok ? 2 : 0;
      g.append(block("failed", x, y(d.ok) - gap, Math.min(y(total), y(d.ok) - gap - 1), true));
    }
    const hit = svg("rect", { class: "hit", x: x0, y: top, width: slot, height: H - top - bottom, tabindex: 0,
      "aria-label": `${d.day}: ${total} requests, ${d.errors} failed` });
    g.append(hit);
    const show = () => {
      tip.replaceChildren(h("div", { className: "desc" }, d.day), h("div", {}, h("b", {}, count(d.ok)), " successful"), h("div", {}, h("b", {}, count(d.errors)), " failed"));
      tip.classList.remove("hidden");
      // Beside the day, so that it never covers the bar it describes.
      const px = box.clientWidth / W, right = (x0 + slot) * px + 4;
      tip.style.left = (right + tip.offsetWidth <= box.clientWidth ? right : x0 * px - tip.offsetWidth - 4) + "px";
    };
    const hide = () => tip.classList.add("hidden");
    for (const ev of ["pointerenter", "focusin"]) g.addEventListener(ev, show);
    for (const ev of ["pointerleave", "focusout"]) g.addEventListener(ev, hide);
    root.append(g);
    if (i === 0 || i === days.length - 1 || (days.length <= 7)) {
      const anchor = days.length <= 7 ? "middle" : i === 0 ? "start" : "end";
      root.append(svg("text", { x: anchor === "middle" ? x0 + slot / 2 : i === 0 ? left : W, y: H - 4, "text-anchor": anchor }, d.day.slice(5)));
    }
  });
  return box;
}
