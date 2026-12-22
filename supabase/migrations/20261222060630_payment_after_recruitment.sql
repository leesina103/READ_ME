-- 모집 시작일부터 입금 확인을 받습니다. 모집 마감은 인터뷰 예약과 재참여 모집에만 적용합니다.
create or replace function public.invitation_terms(p_cohort text) returns jsonb
language sql stable security definer set search_path='' as $$
  select to_jsonb(s) || jsonb_build_object('report_only',(now() at time zone 'Asia/Seoul')::date > s.closes)
    from public.reapply_settings s where cohort=p_cohort and (now() at time zone 'Asia/Seoul')::date >= opens
$$;

create or replace function public.report_guest_payment(p_cohort text,p_payer text,p_fee integer,p_account text,p_name text,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  payment private.reapply_payments%rowtype;
  address text := lower(trim(p_email));
begin
  if length(trim(p_name)) not between 2 and 30 or length(address)>320 or address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    or exists(select 1 from public.member_invitations where lower(trim(email))=address and claimed_by is not null)
    or exists(select 1 from public.profiles p join auth.users u on u.id=p.id where lower(u.email)=address and p.cohort is not null)
    then raise exception 'invalid_payment'; end if;
  perform 1 from public.reapply_settings where cohort=p_cohort and fee=p_fee and account=p_account
    and (now() at time zone 'Asia/Seoul')::date >= opens for share;
  if not found then raise exception 'payment_unavailable'; end if;
  insert into private.reapply_payments(cohort,source,payer,fee,guest_name,guest_email)
    values(p_cohort,'신규',trim(p_payer),p_fee,trim(p_name),address) returning * into payment;
  return jsonb_build_object('id',payment.id,'name',payment.guest_name,'source',payment.source,'cohort',payment.cohort,
    'payer',payment.payer,'fee',payment.fee,'requested_at',payment.requested_at);
end $$;

create or replace function public.my_reapply(p_cohort text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  me public.profiles%rowtype;
  setting jsonb;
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
  setting := public.invitation_terms(p_cohort);
  if setting is null then
    if public.recruitment_open(p_cohort) then return jsonb_build_object('state','preparing','cohort',p_cohort); end if;
    return null;
  end if;
  return setting || jsonb_build_object('state','open','name',me.full_name);
end $$;
