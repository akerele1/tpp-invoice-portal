// Supabase Edge Function: xero-sync
// Part 1: sends portal invoices to Xero through a Xero "Custom Connection". What is sent, and when: see xero.js.
// Part 2: brings payments matched in Xero back to the portal, when that is switched On too: see payments.js.
//
// Called three ways:
//   1. By the hourly schedule (migration 10) with the x-cron-secret header.
//   2. By the portal straight after an invoice is approved, sent, edited or cancelled (any active team member).
//   3. By Settings → Xero connection: "Test connection" (Editors and Super Admins) and "Send to Xero now".
// It does nothing (except "Test connection") until Settings → Xero connection is switched On.
//
// Secrets (Supabase → Edge Functions → Secrets). Never put these in the website:
//   XERO_CLIENT_ID      from the Custom Connection in Xero's developer portal
//   XERO_CLIENT_SECRET  from the same place
//   XERO_SCOPES         optional; only if Xero asks for scopes to be named
//   CRON_SECRET, ALLOWED_DOMAIN, PORTAL_URL  (already set for the weekly email)
// SUPABASE_URL and the server key are provided by Supabase automatically.
//
// What it writes: one record per invoice in the "xero" collection (xero/<invoice id>) saying what Xero
// holds, and settings/xero-status for the last run. Part 1 never changes the invoices themselves; part 2
// adds to (or takes off) their bank payments, and only if nobody has saved the invoice in the meantime.

import { createClient } from "npm:@supabase/supabase-js@2";
import { cfgOf, plan, toXero, xeroError, MAX_PER_RUN } from "./xero.js";
import { pullPayments } from "./payments.js";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
function serverKey(): string {
  const raw = env("SUPABASE_SECRET_KEYS");
  if (raw) {
    try { const j = JSON.parse(raw); const v = typeof j === "string" ? j : (j.default ?? Object.values(j)[0]); if (v) return String(v); }
    catch (_) { if (raw.startsWith("sb_secret_")) return raw; }
  }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}
const PORTAL = env("PORTAL_URL");
const cors = {
  "Access-Control-Allow-Origin": PORTAL ? new URL(PORTAL).origin : "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const msg = (e: unknown) => (e instanceof Error ? e.message : (e as any)?.message || String(e));
const RANK: Record<string, number> = { viewer: 1, contributor: 2, editor: 3, admin: 4 };
const API = "https://api.xero.com/api.xro/2.0";

async function xeroToken(): Promise<string> {
  const id = env("XERO_CLIENT_ID"), secret = env("XERO_CLIENT_SECRET");
  if (!id || !secret) throw new Error("The Xero connection isn't set up yet (XERO_CLIENT_ID / XERO_CLIENT_SECRET secrets are missing).");
  const form = new URLSearchParams({ grant_type: "client_credentials" });
  if (env("XERO_SCOPES")) form.set("scope", env("XERO_SCOPES"));
  const r = await fetch("https://identity.xero.com/connect/token", {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(id + ":" + secret), "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const t = await r.text();
  if (!r.ok) throw new Error("Xero wouldn't connect (" + r.status + "): " + t.slice(0, 200) + " — check the Client ID and secret, and that the Custom Connection is authorised and paid for in Xero.");
  return JSON.parse(t).access_token;
}

async function xero(token: string, method: string, path: string, body?: unknown, idem?: string) {
  const headers: Record<string, string> = { Authorization: "Bearer " + token, Accept: "application/json" };
  if (body) headers["Content-Type"] = "application/json";
  if (idem) headers["Idempotency-Key"] = idem;
  const r = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) { /* not JSON */ }
  return { ok: r.ok, status: r.status, json, text };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const db = createClient(env("SUPABASE_URL"), serverKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  const body = await req.json().catch(() => ({}));
  const domain = env("ALLOWED_DOMAIN").toLowerCase();

  // ---- who is calling?
  let mode: "cron" | "user" | "test" = "cron";
  const cronSecret = env("CRON_SECRET");
  if (!(cronSecret && req.headers.get("x-cron-secret") === cronSecret)) {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = token ? await db.auth.getUser(token) : { data: { user: null } };
    const email = (u?.user?.email || "").toLowerCase();
    if (!email) return reply(401, { error: "Please sign in again." });
    const { data: m, error: me } = await db.from("members").select("role,active").eq("email", email).maybeSingle();
    if (me) return reply(500, { error: "The Xero program could not read the members list: " + me.message });
    if (!m || !m.active || (domain && email.split("@")[1] !== domain) || (RANK[m.role] || 0) < 2) return reply(403, { error: "Only active team members who can raise invoices can send them to Xero." });
    mode = body && (body.test || body.testInvoice || body.deleteTest || body.previewPayments) ? "test" : "user";
    if (mode === "test" && (RANK[m.role] || 0) < 3) return reply(403, { error: "Only Editors and Super Admins can test the Xero connection." });
  }

  const getDoc = async (path: string) => { const { data, error } = await db.from("docs").select("data").eq("path", path).maybeSingle(); if (error) throw error; return data?.data || {}; };
  const putDoc = async (path: string, data: unknown) => {
    const [collection, id] = path.split("/");
    const { error } = await db.from("docs").upsert({ path, collection, id, data });
    if (error) throw error;
  };
  let settings: any, status: any;
  try { settings = await getDoc("settings/main"); status = await getDoc("settings/xero-status"); }
  catch (e) { return reply(500, { error: "The Xero program could not read the portal settings: " + msg(e) }); }
  const cfg = cfgOf(settings);

  const rows = async (col: string) => {
    const out: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("docs").select("id,data").eq("collection", col).order("path").range(from, from + 999);
      if (error) throw error;
      out.push(...data.map((r: any) => ({ ...r.data, id: r.id })));
      if (data.length < 1000) return out;
    }
  };
  const payments = async (tok: string, dry: boolean) => {
    const [invoices, stateRows] = await Promise.all([rows("invoices"), rows("xero")]);
    return pullPayments({
      xero: (method: string, path: string) => xero(tok, method, path),
      invoices, states: Object.fromEntries(stateRows.map((s) => [s.id, s])), cfg, dry,
      today: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()),
      // Saved only if the invoice is still the version that was read (same "rev" check the portal uses).
      saveInvoice: async (inv: any, oldRev: any) => {
        const { id, ...data } = inv;
        data.rev = (+oldRev || 0) + 1;
        const q = db.from("docs").update({ data }).eq("path", "invoices/" + id);
        const { data: hit, error } = await (oldRev == null ? q.is("data->>rev", null) : q.eq("data->>rev", String(oldRev))).select("path");
        if (error) throw error;
        return (hit || []).length === 1;
      },
    });
  };

  // ---- "Preview payments": what part 2 would change, without changing anything. Works while it is Off.
  if (mode === "test" && body.previewPayments) {
    try { return reply(200, { ok: true, ...(await payments(await xeroToken(), true)) }); }
    catch (e) { return reply(502, { error: msg(e) }); }
  }

  // ---- "Send a test draft": the chosen invoice, exactly as it would go, but as a DRAFT numbered TEST-…
  // (drafts don't touch the accounts). Works even while sending is Off, for any date.
  if (mode === "test" && body.testInvoice) {
    try {
      const { data: row, error } = await db.from("docs").select("id,data").eq("path", "invoices/" + String(body.testInvoice)).maybeSingle();
      if (error) throw error;
      if (!row) return reply(404, { error: "That invoice wasn't found." });
      const inv = { id: row.id, ...row.data };
      const council = inv.councilId ? await getDoc("councils/" + inv.councilId) : {};
      if (!council.name) return reply(400, { error: "This invoice has no council, so it can't go to Xero." });
      const tok = await xeroToken();
      if (status.lastTest?.xeroId && !status.lastTest.deletedAt) {
        await xero(tok, "POST", "/Invoices/" + status.lastTest.xeroId, { Invoices: [{ InvoiceID: status.lastTest.xeroId, Status: "DELETED" }] }); // tidy the previous test; ignore failures
      }
      const p = { ...toXero(inv, council, cfg), Status: "DRAFT", InvoiceNumber: "TEST-" + String(inv.number || "").trim(), Reference: "Portal test — safe to delete" };
      const r = await xero(tok, "POST", "/Invoices?summarizeErrors=false", { Invoices: [p] });
      const x = r.json?.Invoices?.[0];
      if (!r.ok || !x || x.HasErrors || (x.ValidationErrors || []).length) return reply(502, { error: "Xero refused the test: " + xeroError(r.ok ? 400 : r.status, r.ok ? { Elements: [x] } : (r.json || r.text)) });
      const t = { xeroId: x.InvoiceID, number: p.InvoiceNumber, portalTotal: Math.round((+inv.amount || 0) * 100) / 100, xeroTotal: x.Total, contact: x.Contact?.Name || "", lines: (x.LineItems || []).length, at: new Date().toISOString() };
      await putDoc("settings/xero-status", { ...status, lastTest: t });
      return reply(200, { ok: true, test: t });
    } catch (e) { return reply(502, { error: msg(e) }); }
  }
  if (mode === "test" && body.deleteTest) {
    const t = status.lastTest;
    if (!t?.xeroId || t.deletedAt) return reply(200, { ok: true, already: true });
    try {
      const tok = await xeroToken();
      const r = await xero(tok, "POST", "/Invoices/" + t.xeroId, { Invoices: [{ InvoiceID: t.xeroId, Status: "DELETED" }] });
      if (!r.ok) return reply(502, { error: xeroError(r.status, r.json || r.text) + " — you can delete it in Xero instead (Invoices → Draft)." });
      await putDoc("settings/xero-status", { ...status, lastTest: { ...t, deletedAt: new Date().toISOString() } });
      return reply(200, { ok: true });
    } catch (e) { return reply(502, { error: msg(e) }); }
  }

  // ---- "Test connection": prove the secrets work and say which Xero organisation they reach.
  if (mode === "test") {
    try {
      const tok = await xeroToken();
      const o = await xero(tok, "GET", "/Organisation");
      if (!o.ok) return reply(502, { error: xeroError(o.status, o.text) });
      const org = o.json?.Organisations?.[0] || {};
      const a = await xero(tok, "GET", "/Accounts?where=" + encodeURIComponent('Code=="' + cfg.account.replace(/"/g, "") + '"'));
      const acc = a.ok ? a.json?.Accounts?.[0] : null;
      await putDoc("settings/xero-status", { ...status, org: org.Name || "", testedAt: new Date().toISOString(), account: acc ? acc.Code + " – " + acc.Name : "" });
      return reply(200, { ok: true, org: org.Name || "", currency: org.BaseCurrency || "", account: acc ? acc.Code + " – " + acc.Name : "", accountMissing: !acc });
    } catch (e) { return reply(502, { error: msg(e) }); }
  }

  if (!cfg.on) return reply(200, { skipped: true, reason: "Xero sending is switched off in Settings." });

  // ---- one run at a time (the hourly timer and a button press could meet)
  const busy = status.runningSince && Date.now() - Date.parse(status.runningSince) < 3 * 60000;
  if (busy) return reply(200, { skipped: true, reason: "Already sending — try again in a minute." });
  const started = new Date().toISOString();
  try { await putDoc("settings/xero-status", { ...status, runningSince: started }); } catch (e) { return reply(500, { error: "Could not start: " + msg(e) }); }

  const done = { created: 0, updated: 0, voided: 0, failed: 0, waiting: 0 };
  let runError = "";
  try {
    const [invoices, councils, stateRows] = await Promise.all([rows("invoices"), rows("councils"), rows("xero")]);
    const states: Record<string, any> = Object.fromEntries(stateRows.map((s) => [s.id, s]));
    // "Try again" on an invoice: forget that Xero refused these exact details, so it is sent again.
    if (mode === "user" && body && typeof body.retry === "string" && states[body.retry]) states[body.retry] = { ...states[body.retry], errorSig: "" };
    const work = plan({ invoices, councils, states, cfg });
    done.waiting = Math.max(0, work.length - MAX_PER_RUN);
    if (work.length) {
      const tok = await xeroToken();
      for (const w of work.slice(0, MAX_PER_RUN)) {
        const s = w.state || {}, now = new Date().toISOString();
        const save = (data: any) => putDoc("xero/" + w.inv.id, { ...s, number: w.inv.number || s.number || "", ...data });
        if (w.kind === "problem") { await save({ error: w.error, errorSig: w.sig, errorAt: now }); done.failed++; continue; }
        let res;
        if (w.kind === "void") {
          res = await xero(tok, "POST", "/Invoices/" + s.xeroId, { Invoices: [{ InvoiceID: s.xeroId, Status: "VOIDED" }] });
          if (res.ok) { await save({ status: "VOIDED", voidedAt: now, error: "", errorSig: "" }); done.voided++; }
        } else {
          let id = w.kind === "update" ? s.xeroId : "";
          if (!id) {
            // Already in Xero with this number (e.g. typed in by hand)? Link to it instead of making a duplicate.
            const f = await xero(tok, "GET", "/Invoices?InvoiceNumbers=" + encodeURIComponent(w.payload.InvoiceNumber) + "&Statuses=DRAFT,SUBMITTED,AUTHORISED,PAID");
            const hit = f.ok ? (f.json?.Invoices || []).find((x: any) => x.Type === "ACCREC") : null;
            if (hit) id = hit.InvoiceID;
          }
          res = await xero(tok, "POST", "/Invoices?summarizeErrors=false", { Invoices: [id ? { ...w.payload, InvoiceID: id } : w.payload] }, "tpp-" + w.inv.id + "-" + w.sig);
          const x = res.json?.Invoices?.[0];
          const bad = x && (x.HasErrors || (x.ValidationErrors || []).length);
          if (res.ok && x && !bad) {
            await save({ xeroId: x.InvoiceID, status: x.Status, sig: w.sig, total: x.Total, sentAt: now, ...(s.firstSentAt ? {} : { firstSentAt: now }), error: "", errorSig: "" });
            if (w.kind === "update" || id) done.updated++; else done.created++;
            continue;
          }
          if (res.ok && bad) res = { ...res, ok: false, status: 400, json: { Elements: [x] } };
        }
        if (!res.ok) {
          // A refusal about the invoice itself (400) waits for the invoice to change; anything else is retried next run.
          await save({ error: xeroError(res.status, res.json || res.text), errorSig: res.status === 400 ? w.sig : "", errorAt: now });
          done.failed++;
          if (res.status === 429 || res.status === 401 || res.status === 403) { runError = xeroError(res.status, res.json || res.text); break; }
        }
      }
    }
  } catch (e) { runError = msg(e); }

  // ---- part 2: payments come back every hour, or when someone presses "Check for payments now".
  let pay: any = null, payError = "";
  if (cfg.pay && (mode === "cron" || body.payments)) {
    try { pay = await payments(await xeroToken(), false); } catch (e) { payError = msg(e); }
  }

  const fresh = await getDoc("settings/xero-status").catch(() => status);
  await putDoc("settings/xero-status", { ...fresh, runningSince: null, lastRun: started, lastMode: mode, lastCounts: done, lastError: runError, ...(pay ? { payRun: started, payCounts: pay.counts, payProblems: pay.problems, payError: "" } : payError ? { payError } : {}) }).catch(() => {});
  if (runError) return reply(502, { error: runError, counts: done });
  if (payError) return reply(502, { error: payError, counts: done });
  return reply(200, { ok: true, counts: done, ...(pay ? { payments: pay.counts } : {}) });
});
