---
name: release-deploy
description: Package and deploy a verified change of the TPP Invoice Portal to Cloudflare Pages and Supabase, with smoke tests and rollback. Use when the user wants to deploy, release, publish, or roll back portal changes.
---
# Release and deploy workflow

## Preconditions
1. `powershell -NoProfile -ExecutionPolicy Bypass -File tools\check.ps1` exits 0. If it does not, fix findings first — do not deploy over a failing gate.
2. List what this release contains (site files changed, new `supabase/NN_*.sql` files to run).
3. Confirm with the user that the timing is fine (staff use the portal during the workday; deploys are near-instant but schema steps are not).

## Site release
1. Prepare the upload folder: the **contents** of `site/` — index.html, `_headers`, backend.js, app.js, `vendor/` — but with `config.js` containing the real Project URL + anon key and the real allowed domain (`theprosperingplace.com`). The repo copy keeps `PASTE_...` placeholders; real values exist only in the uploaded copy.
2. Never include a `service_role` key in the upload; the check script would have failed on it.
3. Cloudflare dashboard → Workers & Pages → the project → Deployments → Create deployment → upload the folder contents.
4. Visit the portal's production URL (see `.kiro/steering/product.md`) (hard-refresh) and run the smoke list below.

## Database release
1. Supabase SQL Editor → run each not-yet-applied migration in filename order, once.
2. Spot-check Table Editor (`docs`, `members`, `audit_log`) and confirm the smoke-test rows appear in `audit_log`.

## Smoke tests (run all, report each)
- Sign-in gate renders; sign-in with a work account succeeds; a non-member account sees the "no access" screen.
- Tabs render with data; totals by council and the dashboard figures are populated.
- Create a Draft invoice from a placement; approve it; print sheet opens with the Xero-style layout.
- Concurrent edit: open one invoice in two tabs; saving in the second shows the conflict message.
- Team panel (editor only): role change persists after refresh.

## Rollback
- Site: restore the previous Cloudflare deployment (or re-upload the previous `site/` contents).
- Schema: add a reversing migration; never ad-hoc `drop`/`delete`. For data loss, use Supabase project backup/restore.
- After any rollback, note which migrations are now applied-but-unused so the next migration accounts for them.

## Post-release
- Update `SETUP.md` section 10 (and `.kiro/steering/operations.md` monthly-check list) if the process itself changed.
