-- 本子柜 · Supabase schema, row-level security, and storage buckets.
-- Run this once in the Supabase SQL Editor (role: postgres).
-- The first admin must be added separately after creating an Auth user:
--   insert into public.admins (user_id) values ('<auth-user-uuid>');

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
grant all on public.admins to service_role;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- One document row per book, using the same JSON shape as the local app.
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.books enable row level security;
grant select on public.books to anon, authenticated;
grant insert, update, delete on public.books to authenticated;
grant all on public.books to service_role;
drop policy if exists "books_select_all" on public.books;
create policy "books_select_all" on public.books for select to anon, authenticated using (true);
drop policy if exists "books_admin_insert" on public.books;
create policy "books_admin_insert" on public.books for insert to authenticated with check (public.is_admin());
drop policy if exists "books_admin_update" on public.books;
create policy "books_admin_update" on public.books for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "books_admin_delete" on public.books;
create policy "books_admin_delete" on public.books for delete to authenticated using (public.is_admin());

-- Single-row tag library shared by all books.
create table if not exists public.tag_library (
  id integer primary key default 1 check (id = 1),
  custom text[] not null default '{}'::text[],
  deleted text[] not null default '{}'::text[],
  updated_at timestamptz not null default now()
);
alter table public.tag_library enable row level security;
grant select on public.tag_library to anon, authenticated;
grant insert, update, delete on public.tag_library to authenticated;
grant all on public.tag_library to service_role;
drop policy if exists "tag_library_select_all" on public.tag_library;
create policy "tag_library_select_all" on public.tag_library for select to anon, authenticated using (true);
drop policy if exists "tag_library_admin_insert" on public.tag_library;
create policy "tag_library_admin_insert" on public.tag_library for insert to authenticated with check (public.is_admin());
drop policy if exists "tag_library_admin_update" on public.tag_library;
create policy "tag_library_admin_update" on public.tag_library for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "tag_library_admin_delete" on public.tag_library;
create policy "tag_library_admin_delete" on public.tag_library for delete to authenticated using (public.is_admin());
insert into public.tag_library (id, custom, deleted) values (1, '{}'::text[], '{}'::text[]) on conflict (id) do nothing;

-- Public submissions: anyone may insert a new submission; only admins can read/update/delete.
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.submissions enable row level security;
grant insert on public.submissions to anon, authenticated;
grant select, update, delete on public.submissions to authenticated;
grant all on public.submissions to service_role;
drop policy if exists "submissions_public_insert" on public.submissions;
create policy "submissions_public_insert" on public.submissions for insert to anon, authenticated with check (true);
drop policy if exists "submissions_admin_select" on public.submissions;
create policy "submissions_admin_select" on public.submissions for select to authenticated using (public.is_admin());
drop policy if exists "submissions_admin_update" on public.submissions;
create policy "submissions_admin_update" on public.submissions for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "submissions_admin_delete" on public.submissions;
create policy "submissions_admin_delete" on public.submissions for delete to authenticated using (public.is_admin());

-- Storage: library files are publicly readable; submission files are private (admin signed URLs only).
insert into storage.buckets (id, name, public, file_size_limit)
values ('library', 'library', true, 52428800), ('submissions', 'submissions', false, 52428800)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit;

drop policy if exists "benzi_library_public_read" on storage.objects;
create policy "benzi_library_public_read" on storage.objects for select to anon, authenticated using (bucket_id = 'library');
drop policy if exists "benzi_library_admin_insert" on storage.objects;
create policy "benzi_library_admin_insert" on storage.objects for insert to authenticated with check (bucket_id = 'library' and public.is_admin());
drop policy if exists "benzi_library_admin_update" on storage.objects;
create policy "benzi_library_admin_update" on storage.objects for update to authenticated using (bucket_id = 'library' and public.is_admin()) with check (bucket_id = 'library' and public.is_admin());
drop policy if exists "benzi_library_admin_delete" on storage.objects;
create policy "benzi_library_admin_delete" on storage.objects for delete to authenticated using (bucket_id = 'library' and public.is_admin());

drop policy if exists "benzi_submissions_public_insert" on storage.objects;
create policy "benzi_submissions_public_insert" on storage.objects for insert to anon, authenticated with check (bucket_id = 'submissions');
drop policy if exists "benzi_submissions_admin_select" on storage.objects;
create policy "benzi_submissions_admin_select" on storage.objects for select to authenticated using (bucket_id = 'submissions' and public.is_admin());
drop policy if exists "benzi_submissions_admin_update" on storage.objects;
create policy "benzi_submissions_admin_update" on storage.objects for update to authenticated using (bucket_id = 'submissions' and public.is_admin()) with check (bucket_id = 'submissions' and public.is_admin());
drop policy if exists "benzi_submissions_admin_delete" on storage.objects;
create policy "benzi_submissions_admin_delete" on storage.objects for delete to authenticated using (bucket_id = 'submissions' and public.is_admin());
