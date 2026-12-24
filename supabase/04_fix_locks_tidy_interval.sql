-- Migration 04: fix locks_tidy cleanup interval
-- The original trigger deleted locks older than 1 day; locks expire in ~30 s
-- so stale rows were accumulating for 24 hours. Changed to 5 minutes.
-- Idempotent: create or replace.

create or replace function public.locks_tidy() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.docs
  where collection = 'locks'
    and updated_at < now() - interval '5 minutes';
  return null;
end $$;
