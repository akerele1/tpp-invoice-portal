---
name: portal-change
description: Safely implement any bug fix or feature change to the TPP Invoice Portal — site JS/HTML or Supabase SQL — following repo conventions and validating with tools/check.ps1. Use whenever the user asks to change, fix, add or update portal behaviour.
---
# Portal change workflow

1. **Classify the change** before editing:
   - UI/behaviour → `site/app.js`
   - Auth, data access, team management, downloads → `site/backend.js`
   - Markup/styles → `site/index.html` (CSP: no inline scripts, no `on*=` attributes)
   - Schema/data → `supabase/` as a new numbered migration (see `db-migration` skill)
   - Deployment values → only the uploaded copy of `site/config.js`, never the repo copy
2. **Read the neighbours first**: open the relevant file section and `.kiro/steering/data-model.md` (collections, RPC names, role tiers) and `.kiro/steering/product.md` (money/status model must not change silently).
3. **Implement a minimal diff.** Keep the `claude.use(...)` seam intact — app.js never talks to Supabase directly. Escape all DB/user-derived values through `esc()` before `innerHTML`. Keep money math on `r2()` and statuses computed by `st()`.
4. **Validate**: run `powershell -NoProfile -ExecutionPolicy Bypass -File tools\check.ps1`. Fix every FAIL. Inspect WARN lines (unescaped `innerHTML` interpolation) and either add `esc()` or consciously accept them.
5. **Report** with: files changed and why; check output tail; the specific manual smoke test for the changed behaviour (e.g. "open an Approved invoice, add a payment, confirm status becomes Part-paid and totals by council update").
6. Never widen an RLS policy, add an external dependency, or store secrets to make a feature work — if a change seems to need that, stop and ask the user.
