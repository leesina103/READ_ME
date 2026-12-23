-- 공개 모집 안내에는 기수 시작일과 신청 가능한 그룹의 기본 지역·시간만 반환합니다.
create function public.recruitment_schedule(p_cohort text) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('starts_at', c.starts_at, 'groups', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'region', g.venue, 'minutes', g.duration_minutes, 'meetings', g.meetings
    ) order by g.meetings->0->>'starts_at',g.venue), '[]'::jsonb)
    from public.membership_group_options(c.name) g
  ))
  from public.cohorts c where c.name=p_cohort
$$;

revoke all on function public.recruitment_schedule(text) from public,anon,authenticated;
grant execute on function public.recruitment_schedule(text) to service_role;
