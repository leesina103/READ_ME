create or replace function public.my_talk_schedule(p_cohort text)
returns table(week_number integer,group_name text,meeting_at timestamptz,due_at timestamptz,opens_at timestamptz,answered boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.has_active_membership() or not public.is_cohort_member(p_cohort) then raise exception 'membership_required' using errcode='42501'; end if;
  return query select w,g.name,case when w%2=1 then s.starts_at else null::timestamptz end,
    case when p_cohort='1기' and w=2 and (s.starts_at at time zone 'Asia/Seoul')::date in (date '2026-12-18', date '2026-12-19')
      then timestamptz '2027-01-03 23:59+09' else public.talk_due_at(null,w,s.starts_at) end,
    public.talk_week_opens_at(p_cohort,w::smallint),
    exists(select 1 from public.completed_talk_weeks a where a.cohort=p_cohort and a.week_number=w and a.user_id=auth.uid())
    from public.cohorts c cross join generate_series(1,8) w
    left join public.talk_groups g on g.id=private.member_view_group(c.name)
    left join public.talk_meetings s on s.group_id=g.id and s.week_number=case when w%2=1 then w else w-1 end where c.name=p_cohort;
end;
$$;
