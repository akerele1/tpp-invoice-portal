// Supabase Edge Function: weekly-overdue
// Sends the weekly overdue-invoices email to the internal addresses chosen in
// Settings → Weekly overdue email.
//
// Called two ways:
//   1. By the hourly schedule (migration 06) with the x-cron-secret header.
//      It only sends on the chosen day + hour, if switched on, and once per day.
//   2. By the "Send a test now" button — the signed-in user must be an active Editor or Super Admin.
//
// Secrets (Supabase → Edge Functions → Secrets). Never put these in the website:
//   SMTP_USER       mailbox that sends, e.g. invoices@theprosperingplace.com
//   SMTP_PASS       that mailbox's app password (Google: 16-character app password)
//   CRON_SECRET     long random text, the same value stored in the Vault by migration 06
//   ALLOWED_DOMAIN  theprosperingplace.com — email only ever goes to this domain
//   PORTAL_URL      https://invoice.theprosperingplace.com
//   SMTP_HOST / SMTP_PORT (optional, default smtp.gmail.com / 465), MAIL_FROM_NAME (optional)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { buildReport, londonNow, shouldSend, cleanRecipients, mailMessage } from "./report.js";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
// Server key: newer projects provide SUPABASE_SECRET_KEYS (JSON, e.g. {"default":"sb_secret_..."});
// older ones SUPABASE_SERVICE_ROLE_KEY. Use whichever works.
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const db = createClient(env("SUPABASE_URL"), serverKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  const domain = env("ALLOWED_DOMAIN").toLowerCase();
  if (!domain) return reply(500, { error: "The ALLOWED_DOMAIN secret is missing, so no email is sent (it stops mail going outside the company)." });

  // ---- who is calling?
  let mode: "cron" | "test";
  const cronSecret = env("CRON_SECRET");
  if (cronSecret && req.headers.get("x-cron-secret") === cronSecret) mode = "cron";
  else {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = token ? await db.auth.getUser(token) : { data: { user: null } };
    const email = (u?.user?.email || "").toLowerCase();
    if (!email) return reply(401, { error: "Please sign in again." });
    const { data: m, error: me } = await db.from("members").select("role,active").eq("email", email).maybeSingle();
    if (me) return reply(500, { error: "The email program could not read the members list: " + me.message });
    if (!m || !m.active || !["editor", "admin"].includes(m.role) || (domain && email.split("@")[1] !== domain)) return reply(403, { error: "Only Editors and Super Admins can send a test email." });
    mode = "test";
  }

  // ---- load settings and data
  const rows = async (col: string) => {
    const out: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("docs").select("id,data").eq("collection", col).order("path").range(from, from + 999);
      if (error) throw error;
      out.push(...data.map((r: any) => ({ id: r.id, ...r.data })));
      if (data.length < 1000) return out;
    }
  };
  const getDoc = async (path: string) => { const { data, error } = await db.from("docs").select("data").eq("path", path).maybeSingle(); if (error) throw error; return data?.data || {}; };
  let settings: any, statusDoc: any;
  try { settings = await getDoc("settings/main"); statusDoc = await getDoc("settings/weekly-status"); }
  catch (e) { return reply(500, { error: "The email program could not read the portal settings: " + (e instanceof Error ? e.message : (e as any)?.message || String(e)) }); }
  const weekly = settings.weekly || {};
  const now = londonNow();
  if (mode === "cron") {
    const s = shouldSend(weekly, now, statusDoc.lastSent);
    if (!s.send) return reply(200, { sent: false, reason: s.why });
  }
  const to = cleanRecipients(weekly.to, domain);
  if (!to.length) return reply(400, { error: "No recipients — add at least one @" + domain + " address in Settings → Weekly overdue email." });
  if (!env("SMTP_USER") || !env("SMTP_PASS")) return reply(500, { error: "The email account isn't set up yet (SMTP_USER / SMTP_PASS secrets are missing)." });

  const [invoices, councils] = await Promise.all([rows("invoices"), rows("councils")]);
  const r = buildReport({ invoices, councils, today: now.date, portalUrl: PORTAL, company: settings.company, opts: { drafts: weekly.drafts !== false, followUps: weekly.followUps !== false } });

  // ---- send (nodemailer: encodes the subject, £ and — correctly; port 465 = secure connection)
  const port = +env("SMTP_PORT", "465");
  const transport = nodemailer.createTransport({
    host: env("SMTP_HOST", "smtp.gmail.com"), port, secure: port === 465,
    auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") },
  });
  try {
    await transport.sendMail(mailMessage({ report: r, test: mode === "test", fromName: env("MAIL_FROM_NAME", "Invoice Portal"), fromAddress: env("SMTP_USER"), to }));
  } catch (e) {
    return reply(502, { error: "The email could not be sent: " + (e instanceof Error ? e.message : String(e)) });
  } finally {
    try { transport.close(); } catch (_) { /* ignore */ }
  }

  // ---- remember it (separate document, so it never overwrites what an Editor saves in Settings)
  const stamp = mode === "cron"
    ? { ...statusDoc, lastSent: now.date, lastSentAt: new Date().toISOString(), lastTo: to, lastCounts: r.counts }
    : { ...statusDoc, lastTest: new Date().toISOString(), lastTestTo: to };
  await db.from("docs").upsert({ path: "settings/weekly-status", collection: "settings", id: "weekly-status", data: stamp });
  return reply(200, { sent: true, mode, to, counts: r.counts });
});
