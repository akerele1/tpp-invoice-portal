-- Migration 06: weekly overdue email — the schedule (Stage B)
-- Every hour, at 5 minutes past, the database "knocks" on the weekly-overdue function.
-- The function itself decides whether to send: only on the day and hour chosen in
-- Settings → Weekly overdue email, only if it's switched on, and only once that day.
-- So you never need to edit this file to change the day, time or recipients.
--
-- BEFORE RUNNING, replace the two placeholders below:
--   YOUR-PROJECT-REF   → the part before .supabase.co in your Project URL
--   PASTE-CRON-SECRET  → the same random secret you set as CRON_SECRET for the function
-- The secret is stored in Supabase Vault (encrypted), not in this table or the website.
-- Safe to run more than once.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Store (or replace) the shared secret in the Vault.
do $$
begin
  if exists (select 1 from vault.secrets where name = 'tpp_weekly_cron_secret') then
    perform vault.update_secret((select id from vault.secrets where name = 'tpp_weekly_cron_secret'), 'PASTE-CRON-SECRET');
  else
    perform vault.create_secret('PASTE-CRON-SECRET', 'tpp_weekly_cron_secret');
  end if;
end $$;

-- (Re)create the hourly job.
select cron.unschedule(jobid) from cron.job where jobname = 'tpp-weekly-overdue';
select cron.schedule(
  'tpp-weekly-overdue',
  '5 * * * *',
  $job$
  select net.http_post(
    url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/weekly-overdue',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'tpp_weekly_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $job$
);

-- To check it later:   select * from cron.job where jobname = 'tpp-weekly-overdue';
-- Recent runs:         select status, start_time, return_message from cron.job_run_details order by start_time desc limit 10;
-- To stop it:          select cron.unschedule('tpp-weekly-overdue');
