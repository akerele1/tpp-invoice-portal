---
inclusion: always
---
# Conventions

## JavaScript (site/app.js, site/backend.js, site/config.js)
- Vanilla ES2020, no imports/build; keep the existing two-file split (UI in app.js, adapter in backend.js) and the `claude.use(...)` seam between them.
- Escape before interpolating: any value sourced from the DB, user input, or an error message passed into `innerHTML`/template strings must go through `esc()` (app.js) / `esc()` (backend.js). Never use `eval`, `new Function`, or `document.write`.
- CSP is `script-src 'self'` with no `unsafe-inline`: no inline `<script>` blocks and no `on*=` handler attributes in index.html. Styles are inline in `<style>` and that is allowed.
- No external CDNs, fonts, trackers, or fetches beyond the configured Supabase origin (`connect-src`). New third-party libraries are vendored only with a real need.
- Money stays in penny-rounded numbers via `r2()`; dates as `en-CA` strings (`YYYY-MM-DD`); statuses stay computed, never stored.

## SQL (supabase/)
- Append-only migrations: a change to live schema gets a NEW file `NN_short_name.sql` (next free number, two digits). Never edit `01_schema.sql` or any file that has already been run; corrections happen in a later migration.
- Migrations must be idempotent (`if not exists`, `create or replace`) so a re-run is harmless.
- Every new table: `enable row level security` plus explicit policies using `public.role_rank(public.my_role())` thresholds, matching the existing pattern (viewer 1 read; contributor 2 invoices/locks write; editor 3 everything else). No `using (true)` policies.
- Helper/RPC functions are `security definer` with `set search_path = public` declared; RPCs called from `backend.js` (`sb.rpc("...")`) must exist in schema SQL — `tools/check.ps1` enforces this contract.
- Destructive statements (`drop table`, `truncate`, `delete` without a key) require explicit user confirmation before being proposed, and prefer additive change instead.

## Secrets
- Only the **anon** key belongs in `site/config.js`; the anon key is public by design and RLS is the protection. The **service_role** key must never appear anywhere in this repo. Real config values are pasted into the deployed copy, not committed here (`config.js` keeps `PASTE_...` placeholders in the repo).

## Process
- Before finishing any change, run `tools/check.ps1` and fix every FAIL. Take its WARN lines seriously for `innerHTML` interpolation.
- Report each change with: what changed, check output, and the short manual smoke test to run in the deployed portal.
