create table public.mediary_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check(char_length(display_name) between 1 and 60),
 headline text not null default '' check(char_length(headline)<=100),
 bio text not null default '' check(char_length(bio)<=500),
 skills text not null default '' check(char_length(skills)<=180),
 portfolio text not null default '' check(char_length(portfolio)<=400)
);
alter table public.mediary_profiles enable row level security;
revoke all on public.mediary_profiles from public,anon,authenticated;
grant select,insert,update,delete on public.mediary_profiles to service_role;
