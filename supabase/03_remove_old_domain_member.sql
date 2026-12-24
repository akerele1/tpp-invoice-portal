-- Migration 03: remove the stale @theprosperingplace.co.uk member row
-- created after domain rebrand to theprosperingplace.com
-- Run once in Supabase SQL Editor. Safe to re-run (delete is a no-op if the row is already gone).
-- Purpose: the domain change left behind a duplicate editor row for the old address.
-- Prerequisite: the matching @theprosperingplace.com row must already exist so the
-- members_guard trigger (last-editor protection) allows this delete.

delete from public.members
where email = 'victor@theprosperingplace.co.uk';
