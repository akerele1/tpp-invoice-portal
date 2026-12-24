---
inclusion: manual
name: operations
description: Deployment, rollback, audit and incident runbooks for the TPP Invoice Portal. Use when asked to deploy, release, back up, review the audit log, or respond to a suspected data incident.
---
# Operations runbook

Full detail lives in `SETUP.md`; this file is the working checklist version.

## Pre-deploy gate
- `powershell -NoProfile -ExecutionPolicy Bypass -File tools\check.ps1` exits 0 (zero FAILs).
- No unconfirmed schema changes pending; migrations to run this release are listed and numbered.

## Deploy (site)
1. Confirm `site/config.js` still has `PASTE_...` placeholders in the repo — real URL/anon key are pasted into the **uploaded copy only**.
2. Cloudflare dashboard → Workers & Pages → `prospering-portal` → Deployments → Create deployment → upload the **contents** of `site/` (index.html, app.js, backend.js, config.js with real values, `_headers`, `vendor/`).
3. Post-deploy smoke: sign-in gate appears; sign in; all tabs render; create a Draft invoice; open the same invoice in a second tab to see the edit-lock conflict path; Settings loads.

## Deploy (database)
1. Run each not-yet-run `supabase/NN_*.sql` once, in filename order, in the Supabase SQL Editor.
2. Record which files are applied (a file run once must never be edited afterwards — corrections go in a new migration).
3. Verify: Table Editor → `docs`, `members`, `audit_log` row counts/policies unchanged unless expected; audit_log shows the smoke-test activity.

## Rollback
- Site: re-upload the previous `site/` contents as a new Cloudflare deployment (Pages keeps prior deployments to restore from).
- Data: never hand-write destructive SQL; use Supabase's backup/restore for the project, or an additive migration that reverses the change.

## Security notes

**Sign-up guard defence-in-depth:** `block_foreign_signups` (trigger on `auth.users`) is belt-and-braces. It fires on first Google provisioning and prevents non-company accounts being created in `auth.users` at all. However, the primary security gate is `my_role()` returning `null` for any email not in `public.members` — the app shows the "no access" screen regardless. If Supabase ever changes their auth internals and the trigger stops firing, the members check still holds. Keep both in place. If you change `ALLOWED_DOMAIN` in `config.js`, also update `allowed_domain()` in the schema (or add a new migration) — they must match.

## Routine checks (monthly)- Export a data copy from Supabase as the extra backup.
- Review `audit_log` for unexpected edits (editors can also see it in the portal database view).
- Re-run the SETUP.md section 6 security checklist (also packaged as the `security-review` skill).

## Suspected incident
1. Settings → remove the person's access, then Supabase Authentication → Users → delete the user.
2. Preserve `audit_log` evidence before any cleanup.
3. If personal data was affected, report to the ICO within 72 hours.
