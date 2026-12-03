-- 운영 자동화에는 소개 원문 대신 두 단계의 완료 여부만 제공합니다.
create function public.first_cohort_member_progress()
returns table (name text, joined boolean, introduced boolean)
language sql stable security definer set search_path = ''
as $$
  select i.name, i.claimed_at is not null and i.claimed_by is not null,
         coalesce(p.introduction_word ~ '[^[:space:]]' and p.bio ~ '[^[:space:]]' and p.cohort_message ~ '[^[:space:]]', false)
  from public.member_invitations i
  left join public.profiles p on p.id = i.claimed_by and p.cohort = i.cohort
  where i.cohort = '1기'
$$;

revoke all on function public.first_cohort_member_progress() from public, anon, authenticated;
grant execute on function public.first_cohort_member_progress() to service_role;
