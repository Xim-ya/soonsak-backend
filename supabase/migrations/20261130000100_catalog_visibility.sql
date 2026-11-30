-- Keep channel records, watch history, and the scheduler's is_active flag intact.
create table public.unavailable_channels (
  channel_id text primary key references public.channels(id),
  reason text not null check (reason in ('terminated', 'missing')),
  verified_at timestamptz not null default now()
);
alter table public.unavailable_channels enable row level security;
revoke all on public.unavailable_channels from public, anon, authenticated;
grant select on public.unavailable_channels to anon, authenticated;
create policy read_unavailable_channels on public.unavailable_channels for select using (true);

insert into public.unavailable_channels (channel_id, reason) values
  ('UC4WKooFxqwPtJNr5X6y2-9w', 'terminated'),
  ('UC9FkqHvNaYAMukdpsBmmSXA', 'terminated'),
  ('UCA2hNDXe7j95zvMwB7DLd-w', 'missing'),
  ('UCguwAEyC1STmy5vqgvNsX9A', 'terminated'),
  ('UCOXAccjfcIvd-uRQgK2Fsrw', 'terminated'),
  ('UCQtSkfvKq209UVGGqWwNEDg', 'terminated'),
  ('UCRT4hxfWfXEP7Iiv3ovI-0A', 'terminated'),
  ('UCVSxU28wrYmGUbzPgiRKKVw', 'terminated');

-- Filter legacy clients' direct table reads. Service-role reads retain all records.
create policy exclude_unavailable_channels on public.channels as restrictive
  for select to anon, authenticated using (
    not exists (select 1 from public.unavailable_channels b where b.channel_id = channels.id)
  );
create policy exclude_unavailable_channel_videos on public.videos as restrictive
  for select to anon, authenticated using (
    not exists (select 1 from public.unavailable_channels b where b.channel_id = videos.channel_id)
  );

-- Explicit filters also apply when a recommendation function runs as its owner.
create view public.catalog_videos with (security_invoker = true) as
  select v.* from public.videos v
  where not exists (select 1 from public.unavailable_channels b where b.channel_id = v.channel_id);
create view public.catalog_contents with (security_invoker = true) as
  select c.* from public.contents c where exists (
    select 1 from public.catalog_videos v
    where v.content_id = c.id and v.content_type = c.content_type
  );
revoke all on public.catalog_videos, public.catalog_contents from public, anon, authenticated, service_role;
grant select on public.catalog_videos, public.catalog_contents to anon, authenticated, service_role;

-- Keep signatures, ranking algorithms, pagination, and caller permissions.
-- Substitute only relation names in the reviewed catalog RPCs, before ranking/limits.
do $migration$
declare
  fn record;
  definition text;
begin
  for fn in select p.oid from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'get_channel_videos', 'get_content_collections', 'get_contents_by_genre',
      'get_distinct_contents_by_channel', 'get_explore_contents_by_trending_score',
      'get_long_runtime_contents', 'get_personalized_curation_videos',
      'get_personalized_recommendations', 'get_random_banner_contents',
      'get_random_curation_videos', 'get_recent_trending_contents',
      'get_recommended_content_for_user', 'get_registered_contents_with_ending',
      'get_seeded_random_contents', 'get_soonsak_top_ten', 'get_top_contents_by_score',
      'get_trending_contents', 'search_contents_korean'
    )
  loop
    definition := regexp_replace(pg_get_functiondef(fn.oid),
      '(from|join)([[:space:]]+)(public[.])?(videos|contents)\M',
      '\1\2public.catalog_\4', 'gi');
    execute definition;
  end loop;
end
$migration$;
