import { api } from "../api.js";
import { usageChart } from "../chart.js";
import { card, count, h, header, table } from "../dom.js";
import { go } from "../router.js";

export async function usage(_, query) {
  header("Usage", "Requests made to X through this worker.");
  const [{ keys }, { accounts, envAccounts }] = await Promise.all([api("/api/keys"), api("/api/accounts")]);
  const choice = (label, name, options) => {
    const s = h("select", { "aria-label": label, onchange: () => {
      const next = { ...query, [name]: s.value };
      go("#/usage?" + new URLSearchParams(Object.entries(next).filter(([, v]) => v)));
    } }, options.map(([v, t]) => h("option", { value: v }, t)));
    s.value = query[name] || options[0][0];
    return s;
  };
  const days = query.days || "30";
  return [
    h("div", { className: "filters" },
      choice("Range", "days", [["30", "Last 30 days"], ["7", "Last 7 days"], ["90", "Last 90 days"]]),
      choice("API key", "key", [["", "All API keys"], ["master", "RETTIWT_API"], ...keys.map((k) => [k.id, k.name])]),
      choice("Account", "account", [["", "All accounts"], ...accounts.map((a) => [a.id, a.name]), ...envAccounts.map((a) => ["env:" + a.name, a.name + " (secret)"])])),
    await usagePanel({ ...query, days }),
  ];
}

/** Requests per day and by endpoint; also part of an account's page. */
export async function usagePanel(query) {
  const u = await api("/api/usage?" + new URLSearchParams(query));
  const ok = u.days.reduce((n, d) => n + d.ok, 0), errors = u.days.reduce((n, d) => n + d.errors, 0);
  if (!ok && !errors) return card(h("h2", {}, "Requests per day"), h("div", { className: "empty" }, `No requests in the last ${query.days} days.`));
  const tile = (label, n) => h("div", { className: "tile" }, h("div", { className: "desc" }, label), h("div", { className: "n" }, n));
  return h("div", { className: "stack" },
    card(h("h2", {}, "Requests per day"), h("p", { className: "desc", style: "margin-bottom:16px" }, "Days are in UTC. Requests refused before reaching X are not counted."),
      h("div", { className: "tiles" }, tile("Requests", count(ok + errors)), tile("Failed", count(errors)), tile("Success rate", Math.floor((ok / (ok + errors)) * 100) + "%")),
      h("div", { className: "legend" }, h("span", {}, h("i", { style: "background:var(--series-ok)" }), "Successful"), h("span", {}, h("i", { style: "background:var(--series-failed)" }), "Failed")),
      usageChart(u.days),
      h("details", {}, h("summary", {}, "Show as table"),
        table(["Day", "Successful", "Failed"], u.days.filter((d) => d.ok + d.errors).reverse().map((d) => [d.day, count(d.ok), count(d.errors)])))),
    card(h("h2", {}, "By endpoint"), table(["Endpoint", "Successful", "Failed"],
      u.routes.map((r) => [h("span", { className: "mono" }, r.route), count(r.ok), count(r.errors)]))));
}
