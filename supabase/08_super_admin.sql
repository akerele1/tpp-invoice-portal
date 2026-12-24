-- Migration 08: Super Admin role, and tighter delete rules
--
-- Roles (lowest to highest):
--   viewer       look only
--   contributor  raise / edit / record money on invoices
--   editor       + councils, placements, settings, team; can delete DRAFT invoices only
--   admin        "Super Admin": everything an Editor can do, and can delete anything
--                (sent / paid invoices, councils and placements). Only a Super Admin can
--                make, change or remove a Super Admin.
-- The activity log (audit_log) still records every change and deletion, and nobody —
-- not even a Super Admin — can edit or delete it from the portal.
--
-- Also tightens a gap: until now the DATABASE let Contributors delete any invoice (the
-- portal's screens didn't offer it). Now: invoices can be deleted only by a Super Admin,
-- or by an Editor when the invoice is a Draft.
--
-- After running, make the first Super Admin (replace the email):
--   update public.members set role = 'admin' where email = 'you@theprosperingplace.com';
-- Safe to run more than once.

-- 1. Allow the new role value
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.members'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%role%'
  loop execute format('alter table public.members drop constraint %I', c); end loop;
end $$;
alter table public.members add constraint members_role_check
  check (role in ('viewer','contributor','editor','admin'));

-- 2. Rank: admin is above editor, so every "editor or above" rule includes it
create or replace function public.role_rank(r text) returns int
language sql immutable as $$
  select case r when 'viewer' then 1 when 'contributor' then 2 when 'editor' then 3 when 'admin' then 4 else 0 end
$$;

-- 3. Deleting documents
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete to authenticated
  using (case
    when collection = 'locks'    then public.role_rank(public.my_role()) >= 2
    when collection = 'invoices' then public.role_rank(public.my_role()) >= 4
                                   or (public.role_rank(public.my_role()) >= 3 and data->>'status' = 'Draft')
    else public.role_rank(public.my_role()) >= 3
  end);

-- 4. Team list: Editors and Super Admins manage it, but only a Super Admin can touch a Super Admin
drop policy if exists members_read  on public.members;
drop policy if exists members_write on public.members;
create policy members_read on public.members for select to authenticated
  using (email = public.my_email() or public.role_rank(public.my_role()) >= 3);
create policy members_write on public.members for all to authenticated
  using      (public.role_rank(public.my_role()) >= 3 and (role <> 'admin' or public.my_role() = 'admin'))
  with check (public.role_rank(public.my_role()) >= 3 and (role <> 'admin' or public.my_role() = 'admin'));

-- 5. Activity log: Editors and Super Admins can read it (nobody can change it)
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (public.role_rank(public.my_role()) >= 3);

-- 6. Never lock everyone out: keep at least one active Editor-or-Super-Admin,
--    and once a Super Admin exists, never remove or demote the last one.
create or replace function public.members_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.audit_log(actor, action, path)
  values (public.my_email(), 'MEMBER_'||tg_op, coalesce(new.email, old.email));
  if tg_op = 'INSERT' then new.added_by := public.my_email(); end if;
  if tg_op in ('DELETE','UPDATE') and old.active and old.role in ('editor','admin')
     and (tg_op = 'DELETE' or new.role not in ('editor','admin') or not new.active) then
    select count(*) into n from public.members where role in ('editor','admin') and active and email <> old.email;
    if n = 0 then raise exception 'There must always be at least one active Editor or Super Admin.'; end if;
  end if;
  if tg_op in ('DELETE','UPDATE') and old.active and old.role = 'admin'
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.active) then
    select count(*) into n from public.members where role = 'admin' and active and email <> old.email;
    if n = 0 then raise exception 'There must always be at least one active Super Admin. Make someone else Super Admin first.'; end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end $$;
