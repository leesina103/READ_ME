-- 연락처는 DB 안에서만 대조하고, 신청자와 예약이 하나씩 연결될 때만 반환합니다.
create function public.first_cohort_confirmations()
returns table(application_id text, name text, booking_id uuid, meeting text)
language sql stable security invoker set search_path = '' as $$
  with approved as (
    select a.*, count(*) over (partition by btrim(a.name)) as same_name
    from public.membership_applications a
    where a.cohort = '1기' and a.status = 'approved' and a.archived_at is null
  )
  select a.id::text, btrim(a.name), i.id, g.meeting
  from approved a
  join (values
    ('599644df-7a1a-4ca8-b9db-08dd03c25d9c'::uuid, '금요일 19:30–22:30'),
    ('0aa80e23-5ded-4add-a030-1277c7150537'::uuid, '토요일 15:00–18:00')
  ) g(id, meeting) on g.id = a.group_id
  join lateral (
    select b.id, count(*) over () as matches from public.interview_applications b
    where b.status = 'booked' and btrim(b.name) = btrim(a.name)
      and regexp_replace(b.phone, '\D', '', 'g') = regexp_replace(a.phone, '\D', '', 'g')
  ) i on i.matches = 1
  where a.same_name = 1 and length(regexp_replace(a.phone, '\D', '', 'g')) >= 10
    and not exists (select 1 from public.operations_state s
      where s.key = 'confirmed:1:' || a.id and s.value->>'status' in ('created','existing'))
$$;
revoke all on function public.first_cohort_confirmations() from public, anon, authenticated;
grant execute on function public.first_cohort_confirmations() to service_role;
