---
inclusion: fileMatch
fileMatchPattern: ["supabase/**", "site/backend.js", "site/app.js"]
---
# Data model (Supabase)

## Tables (`supabase/01_schema.sql`)
- `public.members(email, name, role)` — access list. Roles `viewer`/`contributor`/`editor`; `my_role()` reads the caller's row; `role_rank(r)` maps to 1/2/3. Trigger `members_guard` prevents removing/demoting the last editor.
- `public.docs(path primary key, collection, id, data jsonb, rev int, updated_at)` — the whole app store. `path` = `<collection>/<id>`; `collection` ∈ `invoices | councils | placements | settings | locks`. Trigger `docs_stamp` maintains `rev`/`updated_at`.
- `public.audit_log(at, ...)` — append-only server-side record of mutations; readable by editors only.

## Policies
- `docs_read`: rank ≥ 1 (any member).
- `docs_insert` / `docs_update` / `docs_delete`: `with check`/`using` rank ≥ 2 for `invoices`/`locks`, rank ≥ 3 for every other collection. Preserve this collection-tiered rule when adding collections or tables.
- Trigger `docs_guard` (migration 11): a doc's `path` can never change, and only a Super Admin can set an invoice back to `Draft`.
- `members_read`: own row or any editor; `members_write` (all ops): editor only. `audit_read`: editor only.

## RPCs consumed by `site/backend.js` (keep names/signatures in sync)
- `doc_set(p_path text, p_data jsonb, p_expected_rev int default null)` → `{ok: bool}`; on rev mismatch the app shows the "changed by someone else" message.
- `doc_merge(p_path text, p_data jsonb)` → `{ok: bool}` for partial updates.
- `doc_acquire(p_path text, p_holder text, p_ttl_ms int, p_extra jsonb)` → `{acquired: bool}` for edit locks (`locks/s-<invoiceId>` rows, TTL ~30 s, renewed by the client); `locks_tidy` trigger expires stale holders.

## Client adapter contract (`site/backend.js`)
- Exposes `claude.use("db")` → `{collection(name) → {doc(id), add, onSnapshot}, doc(path)}`, `claude.use("user")` → `{me, can, canEdit}`, `claude.use("team")` → add/remove/setRole, `claude.use("downloads")` → CSV/PDF save.
- Firestore-shaped snapshots (`snapDoc`) wrap Supabase rows so `site/app.js` stays storage-agnostic. Extend this shim rather than calling Supabase directly from app.js.
- Error mapping (`err()`) converts RLS 42501 and JWT expiry into plain-English messages; keep new failure paths mapped too.

## Adding a collection
1. Decide its write tier (contributor or editor) and extend the `case when collection in (...)` branches in every docs policy — all four policies, plus the trigger stamping.
2. Register it in `app.js` state `S` and `sub(name)` subscriptions.
3. New RPCs must be `security definer set search_path = public` and are then listed in this file.
