create table public.weekly_rankings (
  week_start date primary key check (extract(isodow from week_start) = 1),
  policy_version integer not null,
  unavailable text[] not null default '{}',
  lists jsonb not null check (lists ?& array['home','search'] and
    jsonb_array_length(lists->'home') > 0 and jsonb_array_length(lists->'search') > 0),
  published_at timestamptz not null default now()
);
alter table public.weekly_rankings enable row level security;
revoke all on public.weekly_rankings from public, anon, authenticated, service_role;
grant select, insert on public.weekly_rankings to service_role;
grant update(unavailable) on public.weekly_rankings to service_role;
