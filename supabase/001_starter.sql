-- Run on a NEW project. No destructive migration; no service key required.
create table if not exists public.hackday_notes (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
 content text not null check (char_length(content) between 1 and 12000),
 created_at timestamptz not null default now()
);
alter table public.hackday_notes enable row level security;
grant select, insert, update, delete on public.hackday_notes to authenticated;
drop policy if exists "owners read" on public.hackday_notes;
create policy "owners read" on public.hackday_notes for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "owners insert" on public.hackday_notes;
create policy "owners insert" on public.hackday_notes for insert to authenticated with check ((select auth.uid())=user_id);
drop policy if exists "owners update" on public.hackday_notes;
create policy "owners update" on public.hackday_notes for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
drop policy if exists "owners delete" on public.hackday_notes;
create policy "owners delete" on public.hackday_notes for delete to authenticated using ((select auth.uid())=user_id);
