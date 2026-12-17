-- 운영 문자에 필요한 1기 배정 회원의 작성 여부만 반환하고 답변과 소개 원문은 노출하지 않습니다.
create function public.first_cohort_meeting_progress()
returns table (group_id uuid, full_name text, introduced boolean, completed_weeks integer[])
language sql stable security definer set search_path = ''
as $$
  select gm.group_id, p.full_name,
    coalesce(p.introduction_word ~ '[^[:space:]]' and p.bio ~ '[^[:space:]]' and p.cohort_message ~ '[^[:space:]]', false),
    array(select w.week_number::integer from public.completed_talk_weeks w
          where w.cohort = gm.cohort and w.user_id = gm.user_id)
  from public.talk_group_members gm
  join public.profiles p on p.id = gm.user_id and p.cohort = gm.cohort
  where gm.cohort = '1기' and p.onboarding_completed_at is not null
$$;

revoke all on function public.first_cohort_meeting_progress() from public, anon, authenticated;
grant execute on function public.first_cohort_meeting_progress() to service_role;
