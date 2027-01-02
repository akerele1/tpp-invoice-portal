// Xero part 2: brings payments matched in Xero back to the portal's invoices.
// No secrets and no direct network or database calls (they are passed in), so it can be tested on its own
// (tests/xero-payments.spec.js).
//
// Rules:
//   * Only customer payments on sales invoices, dated from the Xero start date, that Xero has matched to the
//     bank (reconciled). Earlier money was already taken off in the opening-balance file.
//   * The invoice is found by its Xero ID, or (for the opening-balance invoices) by its invoice number.
//   * Each payment carries Xero's PaymentID ("xid") in the portal, so it can never be added twice.
//   * Already typed into the portal by hand, for the same amount? It is linked to that entry, not added again.
//   * If adding it would take an invoice over its total, nothing is added: it is listed for a person to check.
//   * A payment is only taken off when Xero itself says that payment was deleted (unmatched). One typed in by
//     hand is never taken off, only unlinked.
//   * Nothing in Xero is ever changed by this part.

import { xeroError } from "./xero.js";

const r2 = (n) => Math.round((+n || 0) * 100) / 100;
const sum = (L) => r2((L || []).reduce((t, x) => t + (+x.amount || 0), 0));
const num = (n) => String(n || "").trim().toUpperCase();
const gbp = (n) => "£" + r2(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const PAGE = 100, MAX_PAGES = 30, MAX_CHECKS = 20;

// "/Date(1798761600000+0000)/" or "2027-01-01T00:00:00" → "2027-01-01"
export function xeroDate(d) {
  const m = /\/Date\((-?\d+)/.exec(String(d || ""));
  if (m) return new Date(+m[1]).toISOString().slice(0, 10);
  const t = String(d || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : "";
}

// Xero's payment records → only the ones that count, in a simple shape, oldest first.
export function usable(raw, cfg) {
  const out = [], seen = new Set();
  let unmatched = 0;
  for (const p of raw || []) {
    const date = xeroDate(p.Date), amount = r2(p.Amount), inv = p.Invoice || {};
    if (!p.PaymentID || seen.has(p.PaymentID)) continue;
    seen.add(p.PaymentID);
    if (p.Status !== "AUTHORISED" || p.PaymentType !== "ACCRECPAYMENT" || (inv.Type && inv.Type !== "ACCREC")) continue;
    if (!date || date < cfg.start || !(amount > 0)) continue;
    if (p.IsReconciled !== true) { unmatched++; continue; }
    out.push({ xid: p.PaymentID, date, amount, ref: String(p.Reference || "").trim(), invId: inv.InvoiceID || "", number: String(inv.InvoiceNumber || "").trim() });
  }
  out.sort((a, b) => a.date.localeCompare(b.date) || a.xid.localeCompare(b.xid));
  return { list: out, unmatched };
}

// What should change. Returns { changes: [{ inv, adds, links }], problems: [...] }
export function planPayments({ invoices = [], states = {}, list = [] }) {
  const have = new Set(), byX = {}, byNo = {};
  for (const i of invoices) {
    for (const p of i.payments || []) if (p.xid) have.add(p.xid);
    const s = states[i.id];
    if (s && s.xeroId) byX[s.xeroId] = i;
    (byNo[num(i.number)] = byNo[num(i.number)] || []).push(i);
  }
  const work = {}, problems = [];
  for (const p of list) {
    if (have.has(p.xid)) continue;
    const bad = (why, i) => problems.push({ xid: p.xid, number: p.number, amount: p.amount, date: p.date, why, ...(i ? { id: i.id } : {}) });
    let i = p.invId && byX[p.invId];
    if (!i) {
      const all = (p.number && byNo[num(p.number)]) || [], live = all.filter((x) => x.status !== "Cancelled");
      if (live.length > 1) { bad("More than one portal invoice has this number."); continue; }
      i = live[0] || all[0];
    }
    if (!i) { bad("This invoice isn't in the portal."); continue; }
    if (i.status === "Cancelled") { bad("This invoice is cancelled in the portal.", i); continue; }
    if (i.status === "Draft") { bad("This invoice is still a Draft in the portal.", i); continue; }
    const w = work[i.id] || (work[i.id] = { inv: i, adds: [], links: [], used: new Set() });
    const gap = (q) => Math.abs(Date.parse(q.date) - Date.parse(p.date)) || 0;
    const hand = (i.payments || []).map((q, k) => ({ q, k })).filter(({ q, k }) => !q.xid && !w.used.has(k) && Math.abs(r2(q.amount) - p.amount) < 0.005).sort((a, b) => gap(a.q) - gap(b.q))[0];
    if (hand) { w.used.add(hand.k); w.links.push({ k: hand.k, p }); continue; }
    const owed = r2(r2(i.amount) - sum(i.payments) - sum(i.adjustments) - sum(w.adds));
    if (p.amount > owed + 0.005) { bad("Adding " + gbp(p.amount) + " would be more than the " + gbp(Math.max(0, owed)) + " the portal says is owed. Check the payments and credits recorded on it.", i); continue; }
    w.adds.push(p);
  }
  return { changes: Object.values(work).filter((w) => w.adds.length || w.links.length).map(({ inv, adds, links }) => ({ inv, adds, links })), problems };
}

// A copy of the invoice with the changes made and noted in its history.
export function applyPayments(inv, { adds = [], links = [], removed = [] }, today) {
  const n = structuredClone(inv), H = [];
  n.payments = n.payments || [];
  for (const { k, p } of links) n.payments[k] = { ...n.payments[k], xid: p.xid };
  if (links.length) H.push("Bank payment matched in Xero (already recorded here): " + links.map(({ p }) => gbp(p.amount)).join(", "));
  for (const p of adds) { n.payments.push({ date: p.date, amount: p.amount, ref: p.ref || "Xero", xid: p.xid, src: "xero" }); H.push("Bank payment " + gbp(p.amount) + " from Xero, banked " + p.date.split("-").reverse().join("/")); }
  for (const xid of removed) {
    const k = n.payments.findIndex((q) => q.xid === xid);
    if (k < 0) continue;
    const q = n.payments[k];
    if (q.src === "xero") { n.payments.splice(k, 1); H.push("Bank payment " + gbp(q.amount) + " taken off: it was removed in Xero"); }
    else { const { xid: _x, ...rest } = q; n.payments[k] = rest; H.push("Payment " + gbp(q.amount) + " was removed in Xero. It was typed in here by hand, so it has been left: please check it"); }
  }
  // Paid without "Mark sent" being clicked: the council plainly has it, and it must not stay under "Not yet sent".
  if (adds.length && n.status === "Approved") { n.status = "Sent"; H.push("Marked sent, because it has been paid"); }
  n.history = [...(n.history || []), ...H.map((t) => ({ d: today, t }))];
  return n;
}

// The whole job. xero(method, path) → { ok, status, json, text }.  saveInvoice(newInvoice, oldRev) → true if saved.
// dry: true only reports what it would do.
export async function pullPayments({ xero, invoices, states, cfg, saveInvoice, today, dry = false }) {
  const raw = [], done = { added: 0, linked: 0, removed: 0, busy: 0, unmatched: 0 };
  for (let page = 1; ; page++) {
    if (page > MAX_PAGES) throw new Error("Xero has more payments than this program can read. Nothing was changed.");
    const r = await xero("GET", "/Payments?where=" + encodeURIComponent('Status=="AUTHORISED"') + "&order=" + encodeURIComponent("Date DESC") + "&page=" + page + "&pageSize=" + PAGE);
    if (r.status === 401 || r.status === 403) throw new Error("Xero wouldn't let the portal read payments (" + r.status + "). In the Xero developer page, check the connection is allowed to read payments (accounting.payments.read), then authorise it again.");
    if (!r.ok) throw new Error(xeroError(r.status, r.json || r.text));
    if (!Array.isArray(r.json && r.json.Payments)) throw new Error("Xero's payments reply wasn't understood. Nothing was changed.");
    const L = r.json.Payments;
    raw.push(...L);
    const last = L.length ? xeroDate(L[L.length - 1].Date) : "";
    if (L.length < PAGE || (last && last < cfg.start)) break; // newest first: everything from the start date has been read
  }
  const { list, unmatched } = usable(raw, cfg);
  done.unmatched = unmatched;
  const { changes, problems } = planPayments({ invoices, states, list });
  const byId = Object.fromEntries(changes.map((c) => [c.inv.id, { ...c, removed: [] }]));

  // Payments the portal has from Xero that Xero no longer lists: ask about each one before touching it.
  const listed = new Set(raw.map((p) => p.PaymentID));
  const gone = invoices.flatMap((i) => (i.payments || []).filter((p) => p.xid && !listed.has(p.xid) && (p.src !== "xero" || p.date >= cfg.start)).map((p) => ({ i, p })));
  for (const { i, p } of gone.slice(0, MAX_CHECKS)) {
    const r = await xero("GET", "/Payments/" + encodeURIComponent(p.xid));
    const x = r.ok && r.json && r.json.Payments && r.json.Payments[0];
    if (x && x.Status === "DELETED") (byId[i.id] = byId[i.id] || { inv: i, adds: [], links: [], removed: [] }).removed.push(p.xid);
    else if (!x) problems.push({ xid: p.xid, number: i.number, amount: r2(p.amount), date: p.date, id: i.id, why: "Xero no longer shows this payment, but didn't say it was deleted. It has been left on the invoice." });
  }

  const preview = [];
  for (const c of Object.values(byId)) {
    const removed = c.removed.map((xid) => c.inv.payments.find((p) => p.xid === xid));
    if (!dry && !(await saveInvoice(applyPayments(c.inv, c, today), c.inv.rev))) { done.busy++; continue; } // someone saved it meanwhile: next run
    done.added += c.adds.length; done.linked += c.links.length; done.removed += removed.length;
    if (dry) {
      const row = (kind, p) => preview.push({ kind, id: c.inv.id, number: c.inv.number, amount: r2(p.amount), date: p.date });
      c.adds.forEach((p) => row("add", p)); c.links.forEach(({ p }) => row("link", p)); removed.forEach((p) => row("remove", p));
    }
  }
  return { counts: { ...done, problems: problems.length }, problems: problems.slice(0, 50), ...(dry ? { preview: preview.slice(0, 200) } : {}) };
}
