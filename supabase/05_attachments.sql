-- Migration 05: file attachments (Stage B)
-- Creates a PRIVATE storage area ("bucket") called attachments, and rules for it:
--   * any active member of the portal can open/download attachments;
--   * Contributors and Editors can attach files to invoices;
--   * only Editors can attach files to placements (placements are Editor-only already);
--   * Editors can delete any attachment; anyone can delete a file they uploaded themselves.
-- Files are never public: there is no link that works without signing in.
-- Safe to run more than once.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 10485760, array[
  'application/pdf',
  'image/png', 'image/jpeg',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv', 'text/plain',
  'message/rfc822', 'application/vnd.ms-outlook'
])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists tpp_attachments_read   on storage.objects;
drop policy if exists tpp_attachments_insert on storage.objects;
drop policy if exists tpp_attachments_delete on storage.objects;

create policy tpp_attachments_read on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.my_role() is not null);

create policy tpp_attachments_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'attachments' and (
      (name like 'invoices/%'   and public.role_rank(public.my_role()) >= 2) or
      (name like 'placements/%' and public.role_rank(public.my_role()) >= 3)
    )
  );

create policy tpp_attachments_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'attachments' and (
      public.role_rank(public.my_role()) >= 3 or
      (public.role_rank(public.my_role()) >= 2 and owner_id = (select auth.uid())::text)
    )
  );
