create table public.mediary_quests (
  id uuid primary key,
  buyer uuid references auth.users(id),
  seller uuid references auth.users(id),
  invite_email text,
  revision bigint not null check(revision >= 0),
  document jsonb not null,
  check (buyer is distinct from seller),
  check ((buyer is null or seller is null) = (invite_email is not null)),
  check (document->>'id' = id::text and (document->>'revision')::bigint = revision)
);
create index quests_buyer on public.mediary_quests(buyer);
create index quests_seller on public.mediary_quests(seller);
create index quests_invite on public.mediary_quests(invite_email) where invite_email is not null;
alter table public.mediary_quests enable row level security;
revoke all on public.mediary_quests from public, anon, authenticated;
grant select,insert,update on public.mediary_quests to service_role;

-- Only change notifications travel through Realtime. Participants fetch the
-- latest validated room from Node, including chat history after reconnect.
create table public.mediary_updates (
  id uuid primary key references public.mediary_quests(id) on delete cascade,
  buyer uuid, seller uuid, revision bigint not null
);
create index updates_buyer on public.mediary_updates(buyer);
create index updates_seller on public.mediary_updates(seller);
alter table public.mediary_updates enable row level security;
revoke all on public.mediary_updates from public, anon, authenticated;
grant select on public.mediary_updates to authenticated;
grant select,insert,update on public.mediary_updates to service_role;
create policy participant_read on public.mediary_updates for select to authenticated
using ((select auth.uid()) in (buyer,seller));
create function public.mediary_changed() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.mediary_updates(id,buyer,seller,revision)
  values(new.id,new.buyer,new.seller,new.revision)
  on conflict(id) do update set revision=excluded.revision,buyer=excluded.buyer,seller=excluded.seller;
  return new;
end $$;
revoke execute on function public.mediary_changed() from public,anon,authenticated;
create trigger publish_revision after insert or update on public.mediary_quests
for each row execute function public.mediary_changed();
alter publication supabase_realtime add table public.mediary_updates;
