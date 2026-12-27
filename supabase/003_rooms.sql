-- Optional server-only demo persistence. Apply to a dedicated Supabase project.
create table if not exists public.mediary_rooms (
  id text primary key,
  generation text not null,
  revision bigint not null check (revision >= 0),
  document jsonb not null,
  check (document->>'id' = id and (document->>'revision')::bigint = revision)
);
alter table public.mediary_rooms enable row level security;
revoke all on public.mediary_rooms from public, anon, authenticated;
grant select,insert,update on public.mediary_rooms to service_role;
