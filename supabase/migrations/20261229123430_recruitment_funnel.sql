-- 체크표의 예약별 확인값만 받아 대조한다. 개인 정보나 개별 대조 결과를 반환하지 않는다.
create function public.operations_recruitment_funnel(p_cohort text, p_checks jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  with bookings as (
    select id, created_at, no_show, btrim(name) as person,
      regexp_replace(phone, '[^0-9]', '', 'g') as digits, p_checks -> (id::text) as checks
    from public.interview_applications where cohort = p_cohort and status = 'booked'
  ), applicants as (
    select a.*, btrim(a.name) as person, regexp_replace(a.phone, '[^0-9]', '', 'g') as digits
    from public.membership_applications a
    where a.cohort = p_cohort and a.archived_at is null
      and not exists (select 1 from private.cohort_transitions t where t.application_id = a.id)
      and not exists (select 1 from private.reapply_payments r where r.application_id = a.id and r.user_id is not null)
  ), pairs as (
    select b.id, a.id as app, a.status, a.email, a.created_at >= b.created_at as ordered,
      count(*) over (partition by b.id) as apps, count(*) over (partition by a.id) as matches
    from bookings b join applicants a using (person,digits)
    where not b.no_show and b.person <> '' and length(b.digits) between 10 and 11
  ), stages as (
    select b.*, p.app, p.status = 'approved' as approved,
      not b.no_show and b.checks->>'attended' = 'true' as attended,
      not b.no_show and b.checks->>'passed' = 'true' as passed,
      not b.no_show and (b.checks->>'paid' = 'true' or exists (
        select 1 from private.reapply_payments r where r.cohort = p_cohort and r.application_id = p.app
          and r.user_id is null and r.confirmed_at is not null
      )) as paid,
      exists (select 1 from public.member_invitations i where i.cohort = p_cohort
        and lower(btrim(i.email)) = lower(btrim(p.email)) and i.claimed_by is not null
        and i.claimed_at >= b.created_at) as joined
    from bookings b left join pairs p on p.id = b.id and p.apps = 1 and p.matches = 1 and p.ordered
  )
  select jsonb_build_object(
    'cancelled', (select count(*) from public.interview_applications where cohort = p_cohort and status = 'cancelled'),
    'booked', count(*), 'absent', count(*) filter (where no_show),
    'missing', count(*) filter (where not no_show and checks is null),
    'attended', count(*) filter (where attended),
    'passed', count(*) filter (where attended and passed),
    'paid', count(*) filter (where paid),
    'paid_after_pass', count(*) filter (where attended and passed and paid),
    'applied', count(app), 'applied_after_payment', count(app) filter (where paid),
    'approved', count(*) filter (where approved),
    'joined', count(*) filter (where approved and joined),
    'unlinked_apps', (select count(*) from applicants) - count(app)
  ) from stages
$$;
revoke all on function public.operations_recruitment_funnel(text,jsonb) from public, anon, authenticated;
grant execute on function public.operations_recruitment_funnel(text,jsonb) to service_role;
