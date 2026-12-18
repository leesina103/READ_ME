-- 기존 예약의 기수는 유지하고 새 모집을 열 때 기본 기수를 변경합니다.
alter table public.interview_applications add column cohort text not null default '1기';
update public.interview_applications set cohort = '2기'
  where created_at >= timestamptz '2026-12-17 00:00:00+09';
alter table public.interview_applications alter column cohort set default '2기';

-- 운영 메일에는 신청 단계와 모임 안내를 대조할 값만 전달합니다.
create function public.operations_agenda_data(p_cohort text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'applications', coalesce((select jsonb_agg(jsonb_build_object('name', a.name, 'status', a.status, 'group_id', a.group_id))
      from public.membership_applications a where a.cohort = p_cohort and a.archived_at is null), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name, 'venue', g.venue, 'duration_minutes', g.duration_minutes,
      'guide_assignments', coalesce((select jsonb_agg(jsonb_build_object('user_id', ga.user_id)) from public.guide_assignments ga where ga.group_id = g.id), '[]'::jsonb),
      'talk_meetings', coalesce((select jsonb_agg(jsonb_build_object('week_number', m.week_number, 'starts_at', m.starts_at, 'venue', m.venue)) from public.talk_meetings m where m.group_id = g.id), '[]'::jsonb)
    )) from public.talk_groups g where g.cohort = p_cohort), '[]'::jsonb)
  )
$$;
revoke all on function public.operations_agenda_data(text) from public, anon, authenticated;
grant execute on function public.operations_agenda_data(text) to service_role;

-- 운영 자동화에는 소개 원문 대신 두 단계의 완료 여부만 제공합니다.
create function public.operations_member_progress(p_cohort text)
returns table (name text, joined boolean, introduced boolean)
language sql stable security definer set search_path = ''
as $$
  select i.name, i.claimed_at is not null and i.claimed_by is not null,
         coalesce(p.introduction_word ~ '[^[:space:]]' and p.bio ~ '[^[:space:]]' and p.cohort_message ~ '[^[:space:]]', false)
  from public.member_invitations i
  left join public.profiles p on p.id = i.claimed_by and p.cohort = i.cohort
  where i.cohort = p_cohort
$$;

revoke all on function public.operations_member_progress(text) from public, anon, authenticated;
grant execute on function public.operations_member_progress(text) to service_role;

-- 운영 문자에 필요한 배정 회원의 작성 여부만 반환하고 답변과 소개 원문은 노출하지 않습니다.
create function public.operations_meeting_progress(p_cohort text)
returns table (group_id uuid, full_name text, introduced boolean, completed_weeks integer[])
language sql stable security definer set search_path = ''
as $$
  select gm.group_id, p.full_name,
    coalesce(p.introduction_word ~ '[^[:space:]]' and p.bio ~ '[^[:space:]]' and p.cohort_message ~ '[^[:space:]]', false),
    array(select w.week_number::integer from public.completed_talk_weeks w
          where w.cohort = gm.cohort and w.user_id = gm.user_id)
  from public.talk_group_members gm
  join public.profiles p on p.id = gm.user_id and p.cohort = gm.cohort
  where gm.cohort = p_cohort and p.onboarding_completed_at is not null
$$;

revoke all on function public.operations_meeting_progress(text) from public, anon, authenticated;
grant execute on function public.operations_meeting_progress(text) to service_role;

-- 연락처는 DB 안에서만 대조하고, 신청자와 예약이 하나씩 연결될 때만 반환합니다.
create function public.operations_confirmations(p_cohort text)
returns table(application_id text, name text, booking_id uuid, meeting text)
language sql stable security definer set search_path = '' as $$
  with approved as (
    select a.*, count(*) over (partition by btrim(a.name)) as same_name
    from public.membership_applications a
    where a.cohort = p_cohort and a.status = 'approved' and a.archived_at is null
  )
  select a.id::text, btrim(a.name), i.id, case g.id when '599644df-7a1a-4ca8-b9db-08dd03c25d9c' then '금요일 19:30–22:30' when '0aa80e23-5ded-4add-a030-1277c7150537' then '토요일 15:00–18:00' else g.name::text end
  from approved a
  join public.talk_groups g on g.id = a.group_id and g.cohort = p_cohort
  left join private.cohort_transitions t on t.application_id = a.id and t.target_cohort = p_cohort
  left join lateral (
    select b.id, count(*) over () as matches from public.interview_applications b
    where b.cohort = p_cohort and not b.no_show and b.status = 'booked' and btrim(b.name) = btrim(a.name)
      and regexp_replace(b.phone, '\D', '', 'g') = regexp_replace(a.phone, '\D', '', 'g')
  ) i on t.application_id is null and i.matches = 1
  where a.same_name = 1 and (t.application_id is not null or (i.id is not null and length(regexp_replace(a.phone, '\D', '', 'g')) >= 10))
    and not exists (select 1 from public.operations_state s
      where s.key = 'confirmed:' || replace(p_cohort, '기', '') || ':' || a.id and s.value->>'status' in ('created','existing'))
$$;
revoke all on function public.operations_confirmations(text) from public, anon, authenticated;
grant execute on function public.operations_confirmations(text) to service_role;
