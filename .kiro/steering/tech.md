---
inclusion: always
---
# Tech context

Static vanilla-JS site with no build step, plus Supabase Postgres. **No Node/npm on this machine** — all tooling is PowerShell (`tools/check.ps1`, `tools/guard-shell.ps1`). Do not introduce package.json, bundlers, or framework dependencies.

## File map
| Path | Role |
|---|---|
| `site/index.html` | Single page: markup, all CSS inline in `<style>`, loads 4 scripts in order: config → vendor/supabase.js → backend.js → app.js |
| `site/config.js` | Only deploy-edited file (URL, anon key, allowed domain, idle minutes) |
| `site/backend.js` | Auth + data adapter exposing `claude.use("db" \| "user" \| "team" \| "downloads")` to app.js |
| `site/app.js` | Whole UI: tabs, invoice forms, batch invoicing, print sheet, team panel |
| `site/vendor/supabase.js` (+ `591.supabase.js`) | Vendored Supabase browser client; keep local, CSP forbids CDNs |
| `site/_headers` | Cloudflare security headers incl. CSP `script-src 'self'` |
| `supabase/01_schema.sql` | Tables, RLS policies, helper functions, RPCs, triggers |
| `supabase/02_import_councils.sql` | One-off council data load |
| `tools/check.ps1` | Validation suite (secrets, CSP/HTML hygiene, JS hazards, SQL policy/function checks, backend↔schema RPC contract) |
| `tools/guard-shell.ps1` | Hook guard blocking destructive shell commands |
| `SETUP.md` | Full manual deployment + GDPR runbook |

## Data architecture
- All app data lives in one table `public.docs`: Firestore-shaped rows keyed by `path = '<collection>/<id>'` with `collection`, `id`, JSONB `data`, integer `rev`. Collections used by app.js: `invoices`, `councils`, `placements`, `settings`, `locks`.
- Writes go through RPCs when concurrency matters: `doc_set` (optimistic `rev` check), `doc_merge`, `doc_acquire` (edit-lock row with TTL). Direct `.upsert()` only where race-free.
- Live updates: `postgres_changes` channels plus a polling interval fallback in `backend.js` `listen()`.
- Auth: Supabase Google OAuth; membership checked against `public.members`; unknown-domain signups blocked by trigger `block_foreign_signups`.
- Audit: `public.audit_log` filled server-side; editors can read it.

## Validation and deployment loop
1. Change code/schema per `.kiro/steering/conventions.md`.
2. Run: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\check.ps1` (hooks run it automatically on agent saves and at task stop; it must exit 0 before any deploy).
3. Deploy: upload the **contents** of `site/` to Cloudflare Pages → Create deployment; run any new `supabase/NN_*.sql` once in the Supabase SQL Editor. See skill `release-deploy`.
