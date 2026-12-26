-- Migration 11: close two ways round the delete rules
-- --------------------------------------------------------------------------
-- 1. A Contributor could turn an invoice into a temporary edit lock (by changing
--    its path to locks/...) and then delete the lock. Locks aren't recorded in the
--    activity log, so the invoice disappeared without a trace.
--    Now: a record's path can never be changed, by anyone.
-- 2. An Editor could set a sent or paid invoice back to Draft and then delete it,
--    although only a Super Admin may delete those.
--    Now: only a Super Admin can set an invoice back to Draft.
--    (The portal's screens never do this, so nobody's normal work changes.)
--
-- Run once in the Supabase SQL Editor. It doesn't depend on a website release.
-- Changes no existing data. Safe to run more than once.

create or replace function public.docs_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.path is distinct from old.path then
    raise exception 'A record cannot be moved or renamed.';
  end if;
  -- An empty my_email() means the SQL Editor or the server, not a portal user.
  if old.collection = 'invoices'
     and new.data->>'status' = 'Draft'
     and old.data->>'status' is distinct from 'Draft'
     and public.my_email() <> ''
     and public.role_rank(public.my_role()) < 4 then
    raise exception 'Only a Super Admin can set an invoice back to Draft.';
  end if;
  return new;
end $$;
drop trigger if exists docs_guard_t on public.docs;
create trigger docs_guard_t before update on public.docs
  for each row execute function public.docs_guard();
