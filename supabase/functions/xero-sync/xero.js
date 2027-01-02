// Turns portal invoices into Xero sales invoices, and decides what needs sending.
// Pure logic: no network, no secrets, so it can be tested on its own (tests/xero-sync.spec.js).
//
// Rules (agreed with the Super Admin, Dec 2026):
//   * Only invoices dated on or after the Xero start date are sent. Earlier unpaid ones go in once,
//     by the opening-balance file (Settings → Xero opening balance).
//   * An invoice is sent when it is Approved, Sent or Disputed: as an AUTHORISED invoice
//     (awaiting payment). Drafts stay in the portal.
//   * If it's edited in the portal afterwards, the Xero copy is updated (Xero refuses once it has payments).
//   * Cancelled in the portal (or deleted) → voided in Xero.
//   * Account 200 Sales, No VAT, GBP, unless Settings say otherwise.

export const XERO_DEFAULTS = { on: false, start: "2027-01-01", account: "200", tax: "NONE", pay: false };
export const MAX_PER_RUN = 40; // Xero allows 60 calls a minute; each invoice takes one or two

const r2 = (n) => Math.round((+n || 0) * 100) / 100;
const dateOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));

export function cfgOf(settings) {
  const x = (settings && settings.xero) || {};
  const c = { ...XERO_DEFAULTS, ...x };
  c.on = x.on === true;
  c.pay = x.pay === true; // bring payments back (payments.js)
  if (!dateOk(c.start)) c.start = XERO_DEFAULTS.start;
  c.account = String(c.account || XERO_DEFAULTS.account).trim();
  c.tax = String(c.tax || XERO_DEFAULTS.tax).trim();
  return c;
}

// Which portal invoices belong in Xero (while not cancelled).
export const wanted = (i, cfg) =>
  ["Approved", "Sent", "Disputed"].includes(i.status) && dateOk(i.invoiceDate) && i.invoiceDate >= cfg.start && r2(i.amount) > 0.005;

// One Xero line per portal line. "Quantity × price" lines keep both when they multiply out exactly;
// everything else (weekly-rate, fixed, deductions) goes as 1 × the line's amount, so the total always matches.
export function lineItems(i, cfg) {
  const out = (i.lines || []).map((l) => {
    const a = r2(l.amount), q = +l.qty || 0, u = +l.unit || 0;
    const qty = l.mode === "qty" && q > 0 && r2(q * u) === a ? q : 1;
    return { Description: String(l.d || "").trim() || "Invoice line", Quantity: qty, UnitAmount: qty === 1 ? a : u, AccountCode: cfg.account, TaxType: cfg.tax };
  });
  const sum = r2(out.reduce((t, l) => t + r2(l.Quantity * l.UnitAmount), 0)), total = r2(i.amount);
  if (!out.length) out.push({ Description: "Invoice " + i.number, Quantity: 1, UnitAmount: total, AccountCode: cfg.account, TaxType: cfg.tax });
  else if (Math.abs(sum - total) > 0.005) out.push({ Description: "Rounding", Quantity: 1, UnitAmount: r2(total - sum), AccountCode: cfg.account, TaxType: cfg.tax });
  return out;
}

export function toXero(i, council, cfg) {
  return {
    Type: "ACCREC",
    Contact: { Name: String((council && council.name) || "Unknown council").trim() },
    InvoiceNumber: String(i.number || "").trim(),
    Reference: String(i.po || i.ref || "").trim(),
    Date: i.invoiceDate,
    DueDate: dateOk(i.dueDate) ? i.dueDate : i.invoiceDate,
    LineAmountTypes: "NoTax",
    CurrencyCode: "GBP",
    Status: "AUTHORISED",
    LineItems: lineItems(i, cfg),
  };
}

// A short fingerprint of what was sent, so an edit in the portal is noticed.
export function sigOf(payload) {
  const s = JSON.stringify(payload);
  let h = 5381;
  for (let k = 0; k < s.length; k++) h = ((h * 33) ^ s.charCodeAt(k)) >>> 0;
  return h.toString(36) + "." + s.length.toString(36);
}

// What to do this run. states: { [invoiceId]: { xeroId, sig, status, error, errorSig } }
export function plan({ invoices = [], councils = [], states = {}, cfg }) {
  const byId = Object.fromEntries(councils.map((c) => [c.id, c]));
  const out = [];
  const seen = new Set();
  for (const i of invoices) {
    seen.add(i.id);
    const s = states[i.id] || {};
    if (i.status === "Cancelled") {
      if (s.xeroId && s.status !== "VOIDED" && s.errorSig !== "void") out.push({ kind: "void", inv: i, state: s, sig: "void" });
      continue;
    }
    if (!wanted(i, cfg)) continue;
    if (!byId[i.councilId]) { if (s.errorSig !== "nocouncil") out.push({ kind: "problem", inv: i, state: s, sig: "nocouncil", error: "This invoice has no council, so it can't go to Xero. Edit the invoice and choose its council." }); continue; }
    const payload = toXero(i, byId[i.councilId], cfg);
    const sig = sigOf(payload);
    if (s.xeroId && s.status !== "VOIDED" && s.sig === sig) continue; // already up to date
    if (s.error && s.errorSig === sig) continue; // already failed with these exact details; wait for a change or "Try again"
    out.push({ kind: s.xeroId && s.status !== "VOIDED" ? "update" : "create", inv: i, state: s, payload, sig });
  }
  // Deleted from the portal after being sent → void the Xero copy too.
  for (const [id, s] of Object.entries(states)) {
    if (!seen.has(id) && s.xeroId && s.status !== "VOIDED" && s.errorSig !== "void") out.push({ kind: "void", inv: { id, number: s.number || "" }, state: s, sig: "void" });
  }
  // Voids and updates first (they fix things already in Xero), then new invoices oldest first.
  const rank = { void: 0, update: 1, problem: 2, create: 3 };
  out.sort((a, b) => rank[a.kind] - rank[b.kind] || String(a.inv.invoiceDate || "").localeCompare(String(b.inv.invoiceDate || "")) || String(a.inv.number).localeCompare(String(b.inv.number)));
  return out;
}

// Xero's error replies → one readable sentence.
export function xeroError(status, body) {
  try {
    const j = typeof body === "string" ? JSON.parse(body) : body;
    const v = (j && j.Elements && j.Elements[0] && j.Elements[0].ValidationErrors) || [];
    const msgs = v.map((x) => x.Message).filter(Boolean);
    if (msgs.length) return [...new Set(msgs)].join(" ");
    if (j && (j.Detail || j.Message || j.Title)) return String(j.Detail || j.Message || j.Title);
  } catch (_) { /* not JSON */ }
  if (status === 401 || status === 403) return "Xero refused the connection (" + status + "). Check the Custom Connection is still active in Xero.";
  if (status === 429) return "Xero says too many requests — the rest will go on the next run.";
  return "Xero replied " + status + (body ? ": " + String(body).slice(0, 200) : "");
}
