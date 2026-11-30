-- A placeholder without a YouTube channel ID cannot be opened or scraped.
update public.channels set is_active = false where btrim(id) = '' and is_active;
create policy require_channel_id on public.channels as restrictive
  for select to anon, authenticated using (btrim(id) <> '');

-- The initial blocklist is small. Collect statistics before planning catalog joins.
analyze public.unavailable_channels;

CREATE OR REPLACE FUNCTION public.get_seeded_random_contents(p_seed double precision, p_limit integer, p_offset integer, p_content_type text DEFAULT NULL::text, p_genre_ids integer[] DEFAULT NULL::integer[], p_origin_countries text[] DEFAULT NULL::text[], p_min_year integer DEFAULT NULL::integer, p_max_year integer DEFAULT NULL::integer, p_min_rating double precision DEFAULT NULL::double precision, p_include_ending boolean DEFAULT NULL::boolean, p_channel_content_ids integer[] DEFAULT NULL::integer[], p_ending_content_ids integer[] DEFAULT NULL::integer[], p_exclude_content_ids integer[] DEFAULT NULL::integer[])
 RETURNS TABLE(content_row jsonb, total_count bigint)
 language sql stable
as $function$
  with page as materialized (
    select c.id, c.content_type, count(*) over () as total_count,
      mod((coalesce(c.random_order, 0)::bigint + 1) * floor(p_seed * 1000000)::bigint
          + c.id * 31, 1000000) as sort_key
    from public.catalog_contents c
    WHERE 
      -- 콘텐츠 타입 필터
      (p_content_type IS NULL OR c.content_type::text = p_content_type)
      -- 장르 필터
      AND (p_genre_ids IS NULL OR c.genre_ids && p_genre_ids)
      -- 국가 필터
      AND (p_origin_countries IS NULL OR c.origin_country && p_origin_countries)
      -- 연도 필터
      AND (p_min_year IS NULL OR EXTRACT(YEAR FROM c.release_date) >= p_min_year)
      AND (p_max_year IS NULL OR EXTRACT(YEAR FROM c.release_date) <= p_max_year)
      -- 평점 필터 (TMDB 10점 척도)
      AND (p_min_rating IS NULL OR c.vote_average >= p_min_rating * 2)
      -- 채널 필터 (채널 content_ids가 지정된 경우에만 필터링)
      AND (p_channel_content_ids IS NULL OR c.id = ANY(p_channel_content_ids))
      -- 결말포함 필터 (ending_content_ids가 지정된 경우에만 필터링)
      AND (p_ending_content_ids IS NULL OR c.id = ANY(p_ending_content_ids))
      -- 제외할 콘텐츠 ID 필터 (시청 완료 콘텐츠 제외)
      AND (p_exclude_content_ids IS NULL OR NOT (c.id = ANY(p_exclude_content_ids)))
    order by sort_key, c.id, c.content_type
    limit p_limit offset p_offset
  )
  select to_jsonb(c), p.total_count
  from page p join public.contents c using (id, content_type)
  order by p.sort_key, p.id, p.content_type;
$function$;
