---
name: db-migration
description: Write Supabase schema or data migrations for the TPP Invoice Portal — new tables, columns, policies, RPCs, triggers, or one-off data fixes. Use when changing anything under supabase/ or when a feature needs new server-side behaviour.
---
# Database migration workflow

1. **Read `supabase/01_schema.sql` end-to-end** plus `.kiro/steering/data-model.md` before proposing DDL. The whole app is the `docs` key/value table plus tiered RLS; most features need no new tables.
2. **Create a new file** `supabase/NN_short_name.sql` where NN is the next free two-digit number (currently 03+). Never modify an already-applied file — including `01_schema.sql` and `02_import_councils.sql`.
3. **Make it idempotent**: `create table if not exists`, `create or replace function/policy/trigger`, `alter table ... add column if not exists`. A re-run must be harmless.
4. **Rules for new objects**:
   - Tables: `enable row level security` + explicit policies using `public.role_rank(public.my_role())` tiers (1 read, 2 invoice/lock writes, 3 everything else). No `using (true)`.
   - Functions/RPCs: `security definer set search_path = public`; RPCs callable from `backend.js` must return a JSON-ish result the adapter can check (`{ok}` / `{acquired}`).
   - Collections: if adding a `docs` collection, extend the collection-tier `case when` branches in all four docs policies and the stamp trigger, then subscribe to it in `app.js`.
5. **Destructive operations** (`drop`, `truncate`, unbounded `delete`, `update` without a key): state the exact statement, the rows it affects, and get explicit user confirmation before including it. Prefer additive or reversing migrations.
6. **Validate**: run `tools/check.ps1` (full mode) — it verifies RLS coverage per table, rejects `using (true)`, checks definer functions declare `search_path`, confirms every `sb.rpc("...")` used by backend.js exists in SQL, and checks migration numbering.
7. **Document** at the top of the file: purpose, date, and whether it must be run before or after the site upload that depends on it.
8. Remind the user the migration runs once, manually, in the Supabase SQL Editor, and that afterwards this file is frozen.
