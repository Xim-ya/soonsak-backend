-- Do not cut over a live installation before its first verified edition.
do $$ begin
  if not exists(select 1 from public.weekly_rankings where week_start <= (now() at time zone 'Asia/Seoul')::date)
    then raise exception 'Publish first weekly ranking before switching readers'; end if;
end $$;

create function public.get_weekly_ranking(p_surface text,p_primary_only boolean default false)
returns table(out_id bigint,out_content_type text,out_title text,out_poster_path text,out_backdrop_path text,out_title_logo text,out_title_logo_lang text,out_trending_score numeric,out_video_id text)
language sql stable security definer set search_path='' as $$
  with latest as (
    select lists,unavailable from public.weekly_rankings
    where week_start <= (now() at time zone 'Asia/Seoul')::date order by week_start desc limit 1
  )
  select c.id,c.content_type::text,c.title::text,c.poster_path::text,c.backdrop_path::text,
    c.title_logo::text,c.title_logo_lang::text,round((r.item->>'score')::numeric,2),chosen.id
  from latest cross join lateral jsonb_array_elements(latest.lists->p_surface) with ordinality r(item,pos)
  join public.catalog_contents c on c.id=(r.item->>'id')::bigint and c.content_type::text=r.item->>'type'
  cross join lateral (
    select v.id::text as id from jsonb_array_elements_text(r.item->'videos') with ordinality ids(id,pos)
    join public.catalog_videos v on v.id=ids.id and v.content_id=c.id and v.content_type=c.content_type
    where v.status in ('confirmed','pending') and not (ids.id=any(latest.unavailable))
      -- Check current titles too: editorial extras are not full-work recaps.
      and v.title !~* '(삭제[[:space:]]*장면|포스터[[:space:]]*(모음|총정리)|예고편|트레일러|티저|루머|유출|예측|trailer|teaser|preview)'
      and (not p_primary_only or v.is_primary) and (p_surface='search' or v.includes_ending is true)
    order by v.is_primary desc nulls last,ids.pos limit 1
  ) chosen
  where p_surface in ('home','search') and c.status in ('confirmed','pending')
  order by r.pos limit case when p_surface='home' then 10 else 15 end
$$;
revoke all on function public.get_weekly_ranking(text,boolean) from public;
grant execute on function public.get_weekly_ranking(text,boolean) to anon,authenticated,service_role;

alter function public.get_recent_trending_contents(integer,integer) rename to recent_trending_before_weekly;
revoke all on function public.recent_trending_before_weekly(integer,integer) from public,anon,authenticated;
create function public.get_recent_trending_contents(p_limit integer default 15,p_days integer default 14)
returns table(out_id bigint,out_content_type text,out_title text,out_poster_path text,out_backdrop_path text,out_title_logo text,out_title_logo_lang text,out_trending_score numeric)
language plpgsql stable security definer set search_path='' as $$
declare surface text;
begin
  surface := case when p_days=7 and p_limit=10 then 'home' when p_days=21 and p_limit=15 then 'search' end;
  if surface is null then
    return query select * from public.recent_trending_before_weekly(p_limit,p_days);
  else
    return query select r.out_id,r.out_content_type,r.out_title,r.out_poster_path,r.out_backdrop_path,
      r.out_title_logo,r.out_title_logo_lang,r.out_trending_score from public.get_weekly_ranking(surface,true) r;
  end if;
end;
$$;
revoke all on function public.get_recent_trending_contents(integer,integer) from public;
grant execute on function public.get_recent_trending_contents(integer,integer) to anon,authenticated,service_role;
