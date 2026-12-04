-- 운영 메일에는 1기 신청 단계와 모임 안내를 대조할 값만 전달합니다.
create function public.first_cohort_agenda_data()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'applications', coalesce((select jsonb_agg(jsonb_build_object('name', a.name, 'status', a.status, 'group_id', a.group_id))
      from public.membership_applications a where a.cohort = '1기' and a.archived_at is null), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name, 'venue', g.venue, 'duration_minutes', g.duration_minutes,
      'guide_assignments', coalesce((select jsonb_agg(jsonb_build_object('user_id', ga.user_id)) from public.guide_assignments ga where ga.group_id = g.id), '[]'::jsonb),
      'talk_meetings', coalesce((select jsonb_agg(jsonb_build_object('week_number', m.week_number, 'starts_at', m.starts_at, 'venue', m.venue)) from public.talk_meetings m where m.group_id = g.id), '[]'::jsonb)
    )) from public.talk_groups g where g.cohort = '1기'), '[]'::jsonb)
  )
$$;
revoke all on function public.first_cohort_agenda_data() from public, anon, authenticated;
grant execute on function public.first_cohort_agenda_data() to service_role;
