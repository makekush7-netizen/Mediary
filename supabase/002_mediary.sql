-- Proposed production persistence schema. Not applied or verified against a live project.
-- Clients are read-only under membership RLS; all mutations must be implemented by a trusted
-- authenticated transactional server using the same version/ledger checks as server/deals.mjs.
create table if not exists public.mediary_deals (
 id uuid primary key default gen_random_uuid(), title text not null, state text not null,
 currency text not null default 'INR' check(currency='INR'), amount_minor bigint not null check(amount_minor>0),
 revision bigint not null default 0, created_at timestamptz not null default now()
);
create table if not exists public.mediary_participants (
 deal_id uuid not null references public.mediary_deals on delete cascade,
 user_id uuid not null references auth.users, role text not null check(role in ('buyer','seller')),
 display_name text not null, primary key(deal_id,role), unique(deal_id,user_id)
);
create table if not exists public.mediary_agreement_versions (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.mediary_deals,
 version integer not null check(version>0), content_hash text not null, amount_minor bigint not null check(amount_minor>0),
 deadline date not null, created_at timestamptz default now(), unique(deal_id,version), unique(deal_id,id)
);
create table if not exists public.mediary_obligations (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.mediary_deals,
 version_id uuid not null, title text not null, acceptance_criteria text not null,
 foreign key(deal_id,version_id) references public.mediary_agreement_versions(deal_id,id), unique(deal_id,id)
);
create table if not exists public.mediary_messages (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.mediary_deals,
 actor text not null, message text not null, source text, created_at timestamptz default now()
);
create table if not exists public.mediary_amendments (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.mediary_deals,
 base_version_id uuid not null, additions jsonb not null, amount_minor bigint not null check(amount_minor>=0),
 deadline_days integer not null check(deadline_days>=0), status text not null,
 foreign key(deal_id,base_version_id) references public.mediary_agreement_versions(deal_id,id)
);
create table if not exists public.mediary_evidence (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.mediary_deals,
 obligation_id uuid not null, actor_id uuid not null references auth.users, description text not null, asset_ref text,
 created_at timestamptz default now(), foreign key(deal_id,obligation_id) references public.mediary_obligations(deal_id,id)
);
create table if not exists public.mediary_settlement_proposals (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.mediary_deals,
 version_id uuid not null, release_minor bigint not null check(release_minor>=0), refund_minor bigint not null check(refund_minor>=0),
 reason text not null, status text not null, foreign key(deal_id,version_id) references public.mediary_agreement_versions(deal_id,id)
);
create table if not exists public.mediary_approvals (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.mediary_deals,
 participant_id uuid not null references auth.users, target_type text not null check(target_type in ('agreement','amendment','settlement')),
 target_id uuid not null, target_hash text not null, created_at timestamptz default now(), unique(target_type,target_id,participant_id),
 foreign key(deal_id,participant_id) references public.mediary_participants(deal_id,user_id)
);
create table if not exists public.mediary_payment_events (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.mediary_deals,
 event_key text not null, kind text not null check(kind in ('fund','release','refund')), amount_minor bigint not null check(amount_minor>0),
 mode text not null check(mode in ('simulated','stripe_test')), created_at timestamptz default now(), unique(deal_id,event_key)
);
create table if not exists public.mediary_audit_events (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.mediary_deals,
 actor text not null, event text not null, detail jsonb, created_at timestamptz default now()
);
create or replace function public.mediary_is_member(d uuid)
returns boolean language sql stable security definer set search_path = public as $$
 select exists(select 1 from public.mediary_participants where deal_id=d and user_id=auth.uid())
$$;
revoke all on function public.mediary_is_member(uuid) from public;
grant execute on function public.mediary_is_member(uuid) to authenticated;
do $$
declare t text;
begin
 foreach t in array array['mediary_deals','mediary_participants','mediary_agreement_versions','mediary_obligations','mediary_messages','mediary_amendments','mediary_evidence','mediary_settlement_proposals','mediary_approvals','mediary_payment_events','mediary_audit_events'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('drop policy if exists member_read on public.%I',t);
 execute format('create policy member_read on public.%I for select to authenticated using (public.mediary_is_member(%I))',t,case when t='mediary_deals' then 'id' else 'deal_id' end);
 end loop;
end $$;
