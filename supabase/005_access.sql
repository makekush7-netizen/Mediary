create function public.quest_backend() returns boolean
language sql stable security invoker set search_path='' as $$
  select encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-quest-proof',''),'UTF8')),'hex')='<server-token-digest>'
$$;
revoke all on function public.quest_backend() from public,anon;
grant execute on function public.quest_backend() to authenticated;
grant select, insert, update on public.mediary_quests to authenticated;
create policy server_read on public.mediary_quests for select to authenticated
using ((select public.quest_backend()) and
 ((select auth.uid()) in (buyer,seller) or invite_email=lower((select auth.jwt())->>'email')));
create policy server_create on public.mediary_quests for insert to authenticated
with check ((select public.quest_backend()) and (select auth.uid()) in (buyer,seller) and revision=0);
create policy server_change on public.mediary_quests for update to authenticated
using ((select public.quest_backend()) and
 ((select auth.uid()) in (buyer,seller) or invite_email=lower((select auth.jwt())->>'email')))
with check ((select public.quest_backend()) and (select auth.uid()) in (buyer,seller));
create policy server_signal_insert on public.mediary_updates for insert to authenticated
with check ((select public.quest_backend()) and (select auth.uid()) in (buyer,seller));
create policy server_signal_update on public.mediary_updates for update to authenticated
using ((select public.quest_backend()) and (select auth.uid()) in (buyer,seller))
with check ((select public.quest_backend()) and (select auth.uid()) in (buyer,seller));
