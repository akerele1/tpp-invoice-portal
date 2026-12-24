-- =====================================================================
-- The Prospering Place – Invoice Portal : database + security rules
-- Run this ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
-- Before running, check the two lines marked  <<< CHANGE ME  below.
-- =====================================================================

-- ---------- 0. Settings ---------------------------------------------
-- Only Google accounts on this domain may ever be created or added.
create or replace function public.allowed_domain() returns text
language sql immutable as $$ select 'theprosperingplace.com'::text $$;   -- <<< CHANGE ME if your Google Workspace email uses another domain

-- ---------- 1. Tables -------------------------------------------------
create table if not exists public.members (
  email      text primary key check (email = lower(email)),
  name       text not null default '',
  role       text not null check (role in ('viewer','contributor','editor')),
  active     boolean not null default true,
  added_by   text,
  created_at timestamptz not null default now(),
  check (split_part(email,'@',2) = public.allowed_domain())
);

create table if not exists public.docs (
  path       text primary key,                      -- e.g. invoices/abc123
  collection text not null check (collection in ('invoices','councils','placements','settings','locks')),
  id         text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text,
  check (path = collection || '/' || id),
  check (pg_column_size(data) < 400000)
);
create index if not exists docs_collection_idx on public.docs (collection);

create table if not exists public.audit_log (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  actor  text,
  action text not null,          -- INSERT / UPDATE / DELETE / MEMBER_*
  path   text not null
);
create index if not exists audit_at_idx on public.audit_log (at desc);

alter table public.members   enable row level security;
alter table public.docs      enable row level security;
alter table public.audit_log enable row level security;

-- ---------- 2. Who is the signed-in person? ---------------------------
create or replace function public.my_email() returns text
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email',''))
$$;

-- Returns 'viewer' | 'contributor' | 'editor' or NULL (no access).
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select m.role from public.members m
  where m.email = public.my_email()
    and m.active
    and split_part(public.my_email(),'@',2) = public.allowed_domain()
    and auth.uid() is not null
$$;

create or replace function public.role_rank(r text) returns int
language sql immutable as $$
  select case r when 'viewer' then 1 when 'contributor' then 2 when 'editor' then 3 else 0 end
$$;

-- ---------- 3. Row-level security -------------------------------------
-- Nothing is readable or writable unless you are an active member.
drop policy if exists docs_read   on public.docs;
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
drop policy if exists docs_delete on public.docs;

create policy docs_read on public.docs for select to authenticated
  using (public.role_rank(public.my_role()) >= 1);

-- invoices + locks: contributors and editors.  councils/placements/settings: editors only.
create policy docs_insert on public.docs for insert to authenticated
  with check (public.role_rank(public.my_role()) >= case when collection in ('invoices','locks') then 2 else 3 end);
create policy docs_update on public.docs for update to authenticated
  using      (public.role_rank(public.my_role()) >= case when collection in ('invoices','locks') then 2 else 3 end)
  with check (public.role_rank(public.my_role()) >= case when collection in ('invoices','locks') then 2 else 3 end);
create policy docs_delete on public.docs for delete to authenticated
  using (public.role_rank(public.my_role()) >= case when collection in ('invoices','locks') then 2 else 3 end);

drop policy if exists members_read  on public.members;
drop policy if exists members_write on public.members;
create policy members_read  on public.members for select to authenticated
  using (email = public.my_email() or public.my_role() = 'editor');
create policy members_write on public.members for all to authenticated
  using (public.my_role() = 'editor') with check (public.my_role() = 'editor');

drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (public.my_role() = 'editor');

-- The public (not-signed-in) key can do nothing at all.
revoke all on public.docs, public.members, public.audit_log from anon;
grant select, insert, update, delete on public.docs    to authenticated;
grant select, insert, update, delete on public.members to authenticated;
grant select on public.audit_log to authenticated;

-- ---------- 4. Stamp who changed what, and keep an audit trail --------
create or replace function public.docs_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'DELETE' then
    new.updated_at := now();
    new.updated_by := public.my_email();
    new.id := split_part(new.path,'/',2);
    new.collection := split_part(new.path,'/',1);
  end if;
  if coalesce(tg_table_name,'') = 'docs' then
    -- locks change every few seconds; don't flood the log with them
    if (tg_op = 'DELETE' and old.collection <> 'locks') or (tg_op <> 'DELETE' and new.collection <> 'locks') then
      insert into public.audit_log(actor, action, path)
      values (public.my_email(), tg_op, case when tg_op='DELETE' then old.path else new.path end);
    end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end $$;
drop trigger if exists docs_stamp_t on public.docs;
create trigger docs_stamp_t before insert or update or delete on public.docs
  for each row execute function public.docs_stamp();

create or replace function public.members_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare editors int;
begin
  insert into public.audit_log(actor, action, path)
  values (public.my_email(), 'MEMBER_'||tg_op, coalesce(new.email, old.email));
  if tg_op = 'INSERT' then new.added_by := public.my_email(); end if;
  -- never allow the last active editor to be removed or demoted (would lock everyone out)
  if (tg_op = 'DELETE' and old.role='editor' and old.active)
     or (tg_op = 'UPDATE' and old.role='editor' and old.active and (new.role <> 'editor' or not new.active)) then
    select count(*) into editors from public.members where role='editor' and active and email <> old.email;
    if editors = 0 then raise exception 'There must always be at least one active Editor.'; end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end $$;
drop trigger if exists members_guard_t on public.members;
create trigger members_guard_t before insert or update or delete on public.members
  for each row execute function public.members_guard();

-- ---------- 5. Safe writes: compare-and-set, locks --------------------
-- Save only if the stored 'rev' still equals what the browser opened.
create or replace function public.doc_set(p_path text, p_data jsonb, p_expected_rev int default null)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare cur jsonb;
begin
  select data into cur from public.docs where path = p_path for update;
  if p_expected_rev is not null and coalesce((cur->>'rev')::int,0) <> p_expected_rev then
    return jsonb_build_object('ok', false, 'reason', 'rev_mismatch');
  end if;
  insert into public.docs(path, collection, id, data)
  values (p_path, split_part(p_path,'/',1), split_part(p_path,'/',2), p_data)
  on conflict (path) do update set data = excluded.data;
  return jsonb_build_object('ok', true);
end $$;

-- Merge fields into an existing document (used for edits of single fields).
create or replace function public.doc_merge(p_path text, p_data jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
begin
  update public.docs set data = data || p_data where path = p_path;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Take or renew a short lock. Returns whether this holder now owns it.
create or replace function public.doc_acquire(p_path text, p_holder text, p_ttl_ms int, p_extra jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path = public as $$
declare cur jsonb; now_ms bigint := (extract(epoch from clock_timestamp())*1000)::bigint;
begin
  if split_part(p_path,'/',1) <> 'locks' then raise exception 'locks only'; end if;
  select data into cur from public.docs where path = p_path for update;
  if cur is not null and (cur->>'_holder') is distinct from p_holder and coalesce((cur->>'_exp')::bigint,0) > now_ms then
    return jsonb_build_object('acquired', false, 'holder', cur->>'_holder');
  end if;
  insert into public.docs(path, collection, id, data)
  values (p_path, 'locks', split_part(p_path,'/',2),
          coalesce(p_extra,'{}'::jsonb) || jsonb_build_object('_holder', p_holder, '_exp', now_ms + p_ttl_ms))
  on conflict (path) do update set data = excluded.data;
  return jsonb_build_object('acquired', true);
end $$;

revoke all on function public.doc_set(text,jsonb,int), public.doc_merge(text,jsonb), public.doc_acquire(text,text,int,jsonb) from public, anon;
grant execute on function public.doc_set(text,jsonb,int), public.doc_merge(text,jsonb), public.doc_acquire(text,text,int,jsonb) to authenticated;
grant execute on function public.my_role() to authenticated;

-- Old locks are useless after a minute; tidy them whenever someone saves.
create or replace function public.locks_tidy() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.docs where collection='locks' and updated_at < now() - interval '1 day';
  return null;
end $$;
drop trigger if exists locks_tidy_t on public.docs;
create trigger locks_tidy_t after insert on public.docs
  for each statement execute function public.locks_tidy();

-- ---------- 6. Only company Google accounts can even be created -------
create or replace function public.block_foreign_signups() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if lower(split_part(coalesce(new.email,''),'@',2)) <> public.allowed_domain() then
    raise exception 'Sign-ups are limited to % accounts.', public.allowed_domain();
  end if;
  return new;
end $$;
drop trigger if exists block_foreign_signups_t on auth.users;
create trigger block_foreign_signups_t before insert on auth.users
  for each row execute function public.block_foreign_signups();

-- ---------- 7. Live updates (so two people see each other's changes) --
alter table public.docs replica identity full;
do $$ begin
  begin alter publication supabase_realtime add table public.docs; exception when duplicate_object then null; end;
end $$;

-- ---------- 8. Your first Editor (YOU) --------------------------------
-- Run this separately, with YOUR work email, after the block above:
--   insert into public.members(email, name, role) values ('you@theprosperingplace.com', 'Your Name', 'editor');
-- (The members_guard trigger records added_by from the signed-in user, which is empty here – that's fine.)
