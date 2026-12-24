-- Migration 07: let the weekly-overdue email program read the portal data (Stage B)
-- Newer Supabase projects don't give the server role ("service_role") access to tables
-- automatically, and 01_schema.sql only granted access to signed-in users. Without this,
-- the email program can't read the settings or the members list ("Only Editors can send a
-- test email" / "permission denied for table docs").
--
-- Grants only what the program needs:
--   * read docs (invoices, councils, settings) to build the report;
--   * read members to check that "Send a test now" was pressed by an active Editor;
--   * insert/update docs to save its "last sent" note (settings/weekly-status).
-- No delete, and nothing on audit_log. The service_role key only exists on Supabase's
-- servers (never in the website). Safe to run more than once.

grant select, insert, update on public.docs    to service_role;
grant select                 on public.members to service_role;
