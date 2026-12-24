-- Migration 10: Xero sync, part 1 (send invoices to Xero)
-- 1. Adds a "xero" collection: one small record per invoice saying what Xero holds
--    (xero/<invoice id>: Xero's invoice ID, its status, when it was sent, any problem).
--    Everyone signed in can read it; only the server's Xero program can write it.
-- 2. Every hour, at 20 minutes past, the database "knocks" on the xero-sync function, which sends
--    anything new or changed. It does nothing until Settings → Xero connection is switched On.
--    It reuses the secret already in the Vault for the weekly email (tpp_weekly_cron_secret),
--    so there is nothing to paste into this file except the project ref, which is already filled in.
-- Safe to run more than once.

-- 1. The new collection
alter table public.docs drop constraint if exists docs_collection_check;
alter table public.docs add constraint docs_collection_check
  check (collection in ('invoices','councils','placements','settings','locks','xero'));

-- Signed-in people can't create, change or delete Xero records (the server's key ignores these rules).
drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert to authenticated
  with check (collection <> 'xero' and public.role_rank(public.my_role()) >= case when collection in ('invoices','locks') then 2 else 3 end);
drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated
  using      (collection <> 'xero' and public.role_rank(public.my_role()) >= case when collection in ('invoices','locks') then 2 else 3 end)
  with check (collection <> 'xero' and public.role_rank(public.my_role()) >= case when collection in ('invoices','locks') then 2 else 3 end);
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete to authenticated
  using (case
    when collection = 'xero'     then false
    when collection = 'locks'    then public.role_rank(public.my_role()) >= 2
    when collection = 'invoices' then public.role_rank(public.my_role()) >= 4
                                   or (public.role_rank(public.my_role()) >= 3 and data->>'status' = 'Draft')
    else public.role_rank(public.my_role()) >= 3
  end);

-- 2. The hourly job
select cron.unschedule(jobid) from cron.job where jobname = 'tpp-xero-sync';
select cron.schedule(
  'tpp-xero-sync',
  '20 * * * *',
  $job$
  select net.http_post(
    url := 'https://rnkrdetjmcpxidbjkgys.supabase.co/functions/v1/xero-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'tpp_weekly_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);

-- To check it later:   select * from cron.job where jobname = 'tpp-xero-sync';
-- Recent runs:         select status, start_time, return_message from cron.job_run_details order by start_time desc limit 10;
-- To stop it:          select cron.unschedule('tpp-xero-sync');
