-- 本子柜 · Supabase Storage buckets + RLS policies
-- 在 Supabase SQL Editor 执行（role: postgres）。
-- 前置：已经执行过 supabase/schema.sql，因此 public.is_admin() 已存在。
-- 本文件可重复执行，不会删除已有文件。

-- 1) 两个存储桶：library 公开读；submissions 私有。
--    单个文件最大 50MB（Supabase Free 方案上限）。
insert into storage.buckets (id, name, public, file_size_limit)
values
  ('library',     'library',     true,  52428800),
  ('submissions', 'submissions', false, 52428800)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit;

-- 2) library：任何人都能读封面/图片/公开文件；只有管理员能上传、覆盖、删除。
drop policy if exists "benzi_library_public_read" on storage.objects;
create policy "benzi_library_public_read"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'library');

drop policy if exists "benzi_library_admin_insert" on storage.objects;
create policy "benzi_library_admin_insert"
on storage.objects for insert
to authenticated
with check (bucket_id = 'library' and public.is_admin());

drop policy if exists "benzi_library_admin_update" on storage.objects;
create policy "benzi_library_admin_update"
on storage.objects for update
to authenticated
using (bucket_id = 'library' and public.is_admin())
with check (bucket_id = 'library' and public.is_admin());

drop policy if exists "benzi_library_admin_delete" on storage.objects;
create policy "benzi_library_admin_delete"
on storage.objects for delete
to authenticated
using (bucket_id = 'library' and public.is_admin());

-- 3) submissions：任何人都能上传投稿附件；只有管理员能查看（含签名链接）、更新、删除。
drop policy if exists "benzi_submissions_public_insert" on storage.objects;
create policy "benzi_submissions_public_insert"
on storage.objects for insert
to anon, authenticated
with check (bucket_id = 'submissions');

drop policy if exists "benzi_submissions_admin_select" on storage.objects;
create policy "benzi_submissions_admin_select"
on storage.objects for select
to authenticated
using (bucket_id = 'submissions' and public.is_admin());

drop policy if exists "benzi_submissions_admin_update" on storage.objects;
create policy "benzi_submissions_admin_update"
on storage.objects for update
to authenticated
using (bucket_id = 'submissions' and public.is_admin())
with check (bucket_id = 'submissions' and public.is_admin());

drop policy if exists "benzi_submissions_admin_delete" on storage.objects;
create policy "benzi_submissions_admin_delete"
on storage.objects for delete
to authenticated
using (bucket_id = 'submissions' and public.is_admin());
