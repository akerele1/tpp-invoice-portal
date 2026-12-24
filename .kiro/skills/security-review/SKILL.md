---
name: security-review
description: Review the TPP Invoice Portal code and configuration against its security baseline — secrets, RLS coverage, CSP, auth, audit, GDPR safeguards. Use when asked for a security check, pre-go-live review, or before real children's-services data is allowed in.
---
# Security review workflow

Work through every item; report PASS/FAIL/N-A with file or dashboard evidence for each.

## Code review (local files)
1. Secrets: `site/config.js` contains only URL + anon key + domain + idle minutes; grep the whole repo for `service_role`, JWT-shaped strings (`eyJ...`), and any Supabase secret. The anon key is public by design — flag anything stronger.
2. RLS: every `create table` in `supabase/*.sql` has `enable row level security` and ≥1 policy; policies gate on `role_rank(my_role())`, not `using (true)`; docs policies keep the collection tiers (invoices/locks ≥2, others ≥3); members write and audit read are editor-only; `members_guard` still blocks removing the last editor; `block_foreign_signups` still exists.
3. Functions: all `security definer` RPCs declare `set search_path`.
4. XSS: scan `site/app.js` and `site/backend.js` for `innerHTML`/template-string interpolations of DB or user values not wrapped in `esc()`; also check `document.write`, `eval`, `new Function`, and inline `on*=` attributes in `index.html`.
5. CSP/headers: `site/_headers` still sets the strict CSP (`script-src 'self'`, no `unsafe-inline` scripts), HSTS, nosniff, DENY framing, `Permissions-Policy`, `Cache-Control: no-store`; index.html loads only same-origin scripts that exist on disk.
6. Sessions: idle sign-out uses `APP_CONFIG.IDLE_MINUTES`; error mapping does not leak raw Supabase messages beyond what's needed.

## Platform review (dashboards — user runs these; give exact click-paths)
7. Google OAuth consent screen is User type **Internal**; Workspace 2-step verification enforced.
8. Supabase: Email/password provider **off**; Google provider on with matching redirect URLs; Site URL = portal domain.
9. Cloudflare, Supabase, Google admin accounts each have 2-step verification.
10. Members list matches real staff; leavers removed same day; editors ≤3.

## Data protection (UK GDPR)
11. ICO registration/privacy notice names the portal; Supabase/Cloudflare processor terms accepted.
12. Personal detail stays minimal (initials/refs); audit trail present for mutations; monthly data export exists.
13. Breach path known: remove access → delete auth user → preserve audit evidence → ICO within 72 hours.

Finish with a one-line verdict: cleared for real data, or the blocking items list.
