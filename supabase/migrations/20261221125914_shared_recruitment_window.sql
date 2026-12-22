-- 기수 시작일과 모임을 정하기 전에도 모집 기간과 회비를 설정할 수 있습니다.
alter table public.reapply_settings drop constraint reapply_settings_cohort_fkey,
  add constraint recruitment_cohort_name check (cohort ~ '^[1-9][0-9]*기$');

-- 이미 예약을 받고 있는 2기는 최초 설정을 저장할 때까지 기존 접수를 유지합니다.
create function public.recruitment_open(p_cohort text) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((select (now() at time zone 'Asia/Seoul')::date between opens and closes
    from public.reapply_settings where cohort=p_cohort),p_cohort='2기',false)
$$;
revoke all on function public.recruitment_open(text) from public;
grant execute on function public.recruitment_open(text) to anon,authenticated,service_role;

create or replace function public.my_reapply(p_cohort text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  me public.profiles%rowtype;
  setting public.reapply_settings%rowtype;
  payment private.reapply_payments%rowtype;
begin
  if auth.uid() is null or not coalesce(public.has_active_membership(),false) then return null; end if;
  select * into me from public.profiles where id=auth.uid();
  if me.cohort is null or me.onboarding_completed_at is null then return null; end if;
  select * into payment from private.reapply_payments where user_id=auth.uid() and cohort=p_cohort;
  if found then
    return jsonb_build_object('state',case when payment.application_id is not null then
      (select status from public.membership_applications where id=payment.application_id)
      when payment.confirmed_at is not null then case when exists(select 1 from public.membership_group_options(p_cohort)) then 'confirmed' else 'scheduling' end else 'waiting' end,
      'cohort',p_cohort,'payer',payment.payer,'fee',payment.fee);
  end if;
  if me.cohort !~ '^[0-9]+기$' or p_cohort !~ '^[0-9]+기$'
     or rtrim(me.cohort,'기')::int >= rtrim(p_cohort,'기')::int
     or exists(select 1 from private.cohort_transitions where user_id=auth.uid()) then return null; end if;
  if not public.recruitment_open(p_cohort) then return null; end if;
  select * into setting from public.reapply_settings where cohort=p_cohort;
  if not found then return jsonb_build_object('state','preparing','cohort',p_cohort); end if;
  return to_jsonb(setting) || jsonb_build_object('state','open','name',me.full_name);
end $$;

alter table public.reapply_settings drop column enabled;
