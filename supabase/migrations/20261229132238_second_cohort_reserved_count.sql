create or replace function public.operations_agenda_data(p_cohort text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'applications', coalesce((select jsonb_agg(jsonb_build_object('name', a.name, 'status', a.status, 'group_id', a.group_id,
      'returning', exists (select 1 from private.cohort_transitions t where t.application_id=a.id and t.target_cohort=a.cohort)
        or exists (select 1 from private.reapply_payments r where r.application_id=a.id and r.cohort=a.cohort and r.user_id is not null)))
      from public.membership_applications a where a.cohort = p_cohort and a.archived_at is null), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name, 'venue', g.venue, 'duration_minutes', g.duration_minutes,
      'reserved_count', case when p_cohort='2기' then private.talk_reserved_count(g.id) end,
      'guide_assignments', coalesce((select jsonb_agg(jsonb_build_object('user_id', ga.user_id)) from public.guide_assignments ga where ga.group_id = g.id), '[]'::jsonb),
      'talk_meetings', coalesce((select jsonb_agg(jsonb_build_object('week_number', m.week_number, 'starts_at', m.starts_at, 'venue', m.venue)) from public.talk_meetings m where m.group_id = g.id), '[]'::jsonb)
    )) from public.talk_groups g where g.cohort = p_cohort), '[]'::jsonb)
  )
$$;
revoke all on function public.operations_agenda_data(text) from public, anon, authenticated;
grant execute on function public.operations_agenda_data(text) to service_role;
