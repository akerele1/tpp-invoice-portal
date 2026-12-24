// Builds the weekly overdue email (subject, HTML and plain text) from the portal's data.
// Pure logic: no network, no secrets — so it can be tested on its own.
// The status rules MUST match site/app.js (tot, paid, adj, bal, days, st). Tests check this.

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const r2 = (n) => Math.round((+n || 0) * 100) / 100;
const sum = (a) => r2((a || []).reduce((t, x) => t + (+x.amount || 0), 0));
const tot = (i) => r2(i.amount), paid = (i) => sum(i.payments), rem = (i) => sum(i.remittances), adj = (i) => sum(i.adjustments);
const bal = (i) => Math.max(0, r2(tot(i) - paid(i) - adj(i)));
const utc = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const daysOver = (i, today) => Math.floor((utc(today) - utc(i.dueDate)) / 864e5);
export function status(i, today) {
  if (i.status === "Cancelled") return i.status;
  if (tot(i) <= 0.005) return "Invalid";
  if (["Draft", "Approved", "Disputed"].includes(i.status)) return i.status;
  if (bal(i) <= 0.005) return "Paid";
  if (daysOver(i, today) > 0) return "Overdue";
  if (paid(i) > 0) return "Part-paid";
  if (rem(i) > 0) return "Remitted";
  return "Sent";
}
const OPEN = ["Sent", "Remitted", "Part-paid", "Overdue", "Disputed"]; // same as the dashboard's "Still to collect"
export const fd = (d) => (d ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : "—");
export const mn = (m) => (m ? `${MONTH[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}` : "—");
export const money = (n) => "£" + (+n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lastChase = (i) => (i.chases || []).map((c) => c.date).filter(Boolean).sort().pop() || "";

export function buildReport({ invoices = [], councils = [], today, portalUrl = "", company = "", opts = {} }) {
  const showDrafts = opts.drafts !== false, showFollow = opts.followUps !== false;
  const cname = (id) => (councils.find((c) => c.id === id) || {}).name || "Unknown council";
  const live = invoices.filter((i) => i.status !== "Cancelled");
  const overdue = live.filter((i) => status(i, today) === "Overdue").sort((a, b) => daysOver(b, today) - daysOver(a, today));
  const disputed = live.filter((i) => status(i, today) === "Disputed");
  const follow = showFollow ? live.filter((i) => i.followUp && i.followUp.date && i.followUp.date <= today).sort((a, b) => a.followUp.date.localeCompare(b.followUp.date)) : [];
  const drafts = showDrafts ? live.filter((i) => ["Draft", "Approved"].includes(i.status)).sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate)) : [];
  const openAll = live.filter((i) => OPEN.includes(status(i, today)));
  const overdueTotal = r2(overdue.reduce((t, i) => t + bal(i), 0)), openTotal = r2(openAll.reduce((t, i) => t + bal(i), 0));
  const byCouncil = {};
  overdue.forEach((i) => { (byCouncil[i.councilId] = byCouncil[i.councilId] || []).push(i); });
  const groups = Object.entries(byCouncil).map(([id, L]) => ({ name: cname(id), L, total: r2(L.reduce((t, i) => t + bal(i), 0)) })).sort((a, b) => b.total - a.total);

  const subject = overdue.length
    ? `Weekly overdue invoices: ${overdue.length} overdue (${money(overdueTotal)}) — ${fd(today)}`
    : `Weekly invoices: nothing overdue — ${fd(today)}`;

  // ---- HTML
  const th = (t, r) => `<th style="text-align:${r ? "right" : "left"};padding:6px 8px;border-bottom:1px solid #cfd5dc;font-size:12px;color:#555;font-weight:600">${t}</th>`;
  const td = (t, r, extra = "") => `<td style="text-align:${r ? "right" : "left"};padding:6px 8px;border-bottom:1px solid #e3e8ee;font-size:13px;${extra}">${t}</td>`;
  const table = (head, rows) => `<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%;margin:6px 0 14px">${"<tr>" + head.join("") + "</tr>"}${rows.join("")}</table>`;
  const h2 = (t) => `<h2 style="font-size:16px;margin:22px 0 6px;color:#123444">${t}</h2>`;
  let html = `<div style="font-family:Segoe UI,Arial,sans-serif;color:#17233b;max-width:760px">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;color:#4d6370">${esc((company || "The Prospering Place").toUpperCase())} · INVOICE PORTAL</p>
<h1 style="font-size:20px;margin:0 0 12px">Weekly overdue report — ${esc(fd(today))}</h1>
<table cellspacing="0" cellpadding="0" style="margin:0 0 8px"><tr>
<td style="padding:10px 14px;background:#fde6e3;border-radius:8px"><div style="font-size:12px;color:#c4271b">Overdue</div><div style="font-size:18px;font-weight:700;color:#c4271b">${money(overdueTotal)}</div><div style="font-size:12px;color:#c4271b">${overdue.length} invoice${overdue.length === 1 ? "" : "s"}</div></td>
<td style="width:10px"></td>
<td style="padding:10px 14px;background:#dcf0f8;border-radius:8px"><div style="font-size:12px;color:#1f7fae">Still to collect (all open)</div><div style="font-size:18px;font-weight:700;color:#1f7fae">${money(openTotal)}</div><div style="font-size:12px;color:#1f7fae">${openAll.length} invoice${openAll.length === 1 ? "" : "s"}</div></td>
</tr></table>`;
  if (!overdue.length) html += `<p style="font-size:14px">✔ Nothing is overdue this week.</p>`;
  groups.forEach((g) => {
    html += h2(`${esc(g.name)} — ${money(g.total)}`) + table(
      [th("Invoice"), th("Customer"), th("Service month"), th("Due"), th("Days overdue", 1), th("Balance", 1), th("Last chased")],
      g.L.map((i) => "<tr>" + td(esc(i.number), 0, "font-family:Consolas,monospace") + td(esc(i.customer)) + td(esc(mn(i.period))) + td(esc(fd(i.dueDate))) + td(String(daysOver(i, today)), 1, daysOver(i, today) > 30 ? "color:#c4271b;font-weight:700" : "") + td(money(bal(i)), 1, "font-weight:700") + td(lastChase(i) ? esc(fd(lastChase(i))) : '<span style="color:#c4271b">never</span>') + "</tr>")
    );
  });
  if (disputed.length) html += h2(`Disputed (${disputed.length}) — not counted as overdue`) + table([th("Invoice"), th("Council"), th("Customer"), th("Reason"), th("Balance", 1)], disputed.map((i) => "<tr>" + td(esc(i.number)) + td(esc(cname(i.councilId))) + td(esc(i.customer)) + td(esc(i.dispute ? i.dispute.reason + (i.dispute.note ? ": " + i.dispute.note : "") : "—")) + td(money(bal(i)), 1) + "</tr>"));
  if (follow.length) html += h2(`Follow-ups due (${follow.length})`) + table([th("Due"), th("Invoice"), th("Council"), th("Note")], follow.map((i) => "<tr>" + td(esc(fd(i.followUp.date))) + td(esc(i.number)) + td(esc(cname(i.councilId))) + td(esc(i.followUp.note || "")) + "</tr>"));
  if (drafts.length) html += h2(`Not yet sent (${drafts.length}) — Draft or Approved`) + table([th("Invoice"), th("Council"), th("Customer"), th("Status"), th("Amount", 1)], drafts.map((i) => "<tr>" + td(esc(i.number)) + td(esc(cname(i.councilId))) + td(esc(i.customer)) + td(esc(i.status)) + td(money(tot(i)), 1) + "</tr>"));
  html += `<p style="font-size:13px;margin-top:20px">${portalUrl ? `<a href="${esc(portalUrl)}" style="color:#1f7fae;font-weight:700">Open the Invoice Portal</a> · ` : ""}Log each chase in the portal so everyone can see it was done.</p>
<p style="font-size:11px;color:#777">Sent automatically by the Invoice Portal to internal staff only. It contains customer names — please don't forward it outside the organisation. Change the recipients, day or time in Settings → Weekly overdue email.</p></div>`;

  // ---- plain text
  const lines = [`Weekly overdue report — ${fd(today)}`, "", `Overdue: ${money(overdueTotal)} (${overdue.length} invoices)`, `Still to collect (all open): ${money(openTotal)} (${openAll.length} invoices)`, ""];
  if (!overdue.length) lines.push("Nothing is overdue this week.", "");
  groups.forEach((g) => { lines.push(`${g.name} — ${money(g.total)}`); g.L.forEach((i) => lines.push(`  ${i.number}  ${i.customer}  ${mn(i.period)}  due ${fd(i.dueDate)}  ${daysOver(i, today)} days overdue  ${money(bal(i))}  last chased ${lastChase(i) ? fd(lastChase(i)) : "never"}`)); lines.push(""); });
  if (disputed.length) { lines.push(`Disputed (${disputed.length}):`); disputed.forEach((i) => lines.push(`  ${i.number}  ${cname(i.councilId)}  ${i.customer}  ${money(bal(i))}`)); lines.push(""); }
  if (follow.length) { lines.push(`Follow-ups due (${follow.length}):`); follow.forEach((i) => lines.push(`  ${fd(i.followUp.date)}  ${i.number}  ${i.followUp.note || ""}`)); lines.push(""); }
  if (drafts.length) { lines.push(`Not yet sent (${drafts.length}):`); drafts.forEach((i) => lines.push(`  ${i.number}  ${cname(i.councilId)}  ${i.customer}  ${i.status}  ${money(tot(i))}`)); lines.push(""); }
  if (portalUrl) lines.push("Open the portal: " + portalUrl);
  lines.push("Internal only — contains customer names. Change recipients/day/time in Settings → Weekly overdue email.");

  return { subject, html, text: lines.join("\n"), counts: { overdue: overdue.length, overdueTotal, disputed: disputed.length, followUps: follow.length, drafts: drafts.length, open: openAll.length, openTotal } };
}

// When should the scheduled run send? (day 0=Sunday…6=Saturday, hour 0–23, both in UK time)
export function londonNow(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false, weekday: "short" }).formatToParts(date).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { date: `${p.year}-${p.month}-${p.day}`, day: wd, hour: +p.hour % 24 };
}
export function shouldSend(weekly, now, lastSent) {
  if (!weekly || !weekly.enabled) return { send: false, why: "switched off" };
  if (+weekly.day !== now.day || +weekly.hour !== now.hour) return { send: false, why: "not the chosen day and hour" };
  if (lastSent === now.date) return { send: false, why: "already sent today" };
  return { send: true };
}
export function cleanRecipients(list, domain) {
  const d = String(domain || "").toLowerCase();
  return [...new Set((list || []).map((e) => String(e).trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && (!d || e.split("@")[1] === d)))];
}

// The message handed to the mail library (shared by the server and the tests).
export function mailMessage({ report, test = false, fromName = "Invoice Portal", fromAddress, to }) {
  return {
    from: { name: fromName, address: fromAddress },
    to,
    subject: (test ? "[TEST] " : "") + report.subject,
    text: report.text,
    html: report.html,
  };
}
