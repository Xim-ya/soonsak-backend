alter table public.videos add column mapping_review_reason text;
update public.videos set status='needs_review', mapping_review_reason='기존 저신뢰 매핑'
where status='low_confidence';

insert into public.videos(id,title,channel_id,status,mapping_review_reason,is_primary)
select f.video_id,f.title,c.id,'needs_review',f.failure_reason,false
from public.failed_videos f left join public.channels c on c.id=f.channel_id
where f.failure_reason like '%TMDB 매칭 실패%' on conflict(id) do nothing;

create policy hide_unreviewed_mappings on public.videos as restrictive for select to anon, authenticated
using (status in ('pending','confirmed') or exists
  (select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

create or replace view public.catalog_videos with (security_invoker=true) as
select v.id,v.content_id,v.content_type,v.title,v.thumbnail_url,v.runtime,v.is_primary,v.includes_ending,
v.channel_id,v.uploaded_at,v.updated_at,v.youtube_view_count,v.youtube_like_count,v.status
from public.videos v where v.status in ('pending','confirmed') and v.content_id is not null
and not exists(select 1 from public.unavailable_channels b where b.channel_id=v.channel_id);

-- Older ingestion clients may continue submitting the legacy low-confidence status.
create function public.normalize_mapping_review() returns trigger language plpgsql as $$
begin
  if new.status='low_confidence' then
    new.status := 'needs_review';
    new.mapping_review_reason := coalesce(new.mapping_review_reason,'저신뢰 매핑');
  end if;
  if new.status='confirmed' and (new.content_id is null or new.content_type is null) then
    raise exception 'Select a work before confirming its video mapping';
  end if;
  return new;
end $$;
create trigger normalize_mapping_review before insert or update of status on public.videos
for each row execute function public.normalize_mapping_review();
