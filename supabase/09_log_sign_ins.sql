-- Migration 09: record sign-ins in the activity log
-- --------------------------------------------------------------------------
-- Until now the activity log (audit_log) only recorded saved changes, so a
-- person who signed in and only looked at things left no trace.
--
-- This adds one database function, log_sign_in(). The portal calls it each
-- time someone opens it after signing in. It writes one line to the log:
--   SIGN_IN          a team member opened the portal
--   SIGN_IN_REFUSED  someone with a company address who is NOT on the team
--                    tried (the portal turned them away)
-- At most one line per person per 30 minutes, so reloading the page doesn't
-- flood the log. The email recorded is taken from the person's sign-in
-- token by the database itself, so nobody can log a sign-in for someone else.
-- Nobody can edit or delete these lines (same as the rest of the log).
--
-- Safe to run more than once. Changes no existing data.

create or replace function public.log_sign_in() returns text
language plpgsql security definer set search_path = public as $$
declare
  e   text := public.my_email();
  act text;
begin
  -- only company addresses; anything else is ignored
  if e = '' or split_part(e, '@', 2) <> public.allowed_domain() then
    return 'ignored';
  end if;
  act := case when public.my_role() is null then 'SIGN_IN_REFUSED' else 'SIGN_IN' end;
  if exists (select 1 from public.audit_log
             where actor = e and action = act and at > now() - interval '30 minutes') then
    return 'recent';
  end if;
  insert into public.audit_log(actor, action, path) values (e, act, 'sign-in/' || e);
  return act;
end $$;

-- Only signed-in people may call it (not the public "anon" key on its own).
revoke all on function public.log_sign_in() from public, anon;
grant execute on function public.log_sign_in() to authenticated;
