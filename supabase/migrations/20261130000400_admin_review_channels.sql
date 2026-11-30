-- Reviewers can inspect quarantined records even after the source channel closes.
alter policy exclude_unavailable_channel_videos on public.videos using (
  not exists (select 1 from public.unavailable_channels b where b.channel_id=videos.channel_id)
  or (videos.status='needs_review' and exists (
    select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'
  ))
);
