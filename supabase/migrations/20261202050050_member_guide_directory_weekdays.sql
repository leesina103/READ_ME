-- 기존 회원용 가이드 명단에 진행 중이거나 예정된 기수의 담당 요일을 붙인다.
create function public.member_guide_directory()
returns table(guide_id uuid, nickname text, introduction text, weekdays integer[])
language sql stable security definer set search_path = '' as $$
  select guide.guide_id, guide.nickname, guide.introduction, days.weekdays
  from public.member_guide_profiles() guide
  cross join lateral (
    select array(
      select distinct extract(isodow from m.starts_at at time zone 'Asia/Seoul')::integer as weekday
      from public.guide_assignments a
      join public.talk_groups g on g.id = a.group_id
      join public.cohorts c on c.name = g.cohort
      join public.talk_meetings m on m.group_id = g.id
      where a.user_id = guide.guide_id and (c.ends_at is null or c.ends_at > now())
      order by weekday
    ) as weekdays
  ) days
  order by days.weekdays[1] nulls last, guide.nickname, guide.guide_id;
$$;
revoke all on function public.member_guide_directory() from public, anon;
grant execute on function public.member_guide_directory() to authenticated;
