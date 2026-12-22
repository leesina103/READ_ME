create table public.reapply_settings (
  cohort text primary key references public.cohorts(name),
  opens date not null, closes date not null, deadline date not null,
  fee integer not null check(fee > 0),
  bank text not null check(length(trim(bank)) between 1 and 50),
  account text not null check(account ~ '^[0-9-]{5,40}$' and account ~ '[0-9]'),
  holder text not null check(length(trim(holder)) between 1 and 60),
  refund text not null check(length(trim(refund)) between 1 and 2000),
  enabled boolean not null default false,
  check(opens <= deadline and deadline <= closes)
);
alter table public.reapply_settings enable row level security;
revoke all on public.reapply_settings from public, anon, authenticated;
grant select,insert,update on public.reapply_settings to authenticated;
create policy reapply_admin on public.reapply_settings to authenticated
  using ((auth.jwt()->'app_metadata'->>'role')='admin')
  with check ((auth.jwt()->'app_metadata'->>'role')='admin');

create table private.reapply_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  cohort text not null references public.reapply_settings,
  source text not null, payer text not null check(length(trim(payer)) between 1 and 50),
  fee integer not null, requested_at timestamptz not null default now(),
  confirmed_at timestamptz, confirmed_by uuid,
  note text not null default '' check(length(note)<=1000),
  application_id bigint unique references public.membership_applications on delete cascade,
  unique(user_id,cohort)
);
alter table private.reapply_payments enable row level security;
revoke all on private.reapply_payments from public,anon,authenticated;

create function public.my_reapply(p_cohort text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  me public.profiles%rowtype;
  setting public.reapply_settings%rowtype;
  payment private.reapply_payments%rowtype;
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if auth.uid() is null or not coalesce(public.has_active_membership(),false) then return null; end if;
  select * into me from public.profiles where id=auth.uid();
  if me.cohort is null or me.onboarding_completed_at is null then return null; end if;
  select * into payment from private.reapply_payments where user_id=auth.uid() and cohort=p_cohort;
  if found then
    return jsonb_build_object('state',case when payment.application_id is not null then
      (select status from public.membership_applications where id=payment.application_id)
      when payment.confirmed_at is not null then 'confirmed' else 'waiting' end,
      'cohort',p_cohort,'payer',payment.payer,'fee',payment.fee);
  end if;
  if me.cohort !~ '^[0-9]+기$' or p_cohort !~ '^[0-9]+기$'
     or rtrim(me.cohort,'기')::int >= rtrim(p_cohort,'기')::int
     or exists(select 1 from private.cohort_transitions where user_id=auth.uid()) then return null; end if;
  select * into setting from public.reapply_settings where cohort=p_cohort and enabled and today between opens and closes;
  if not found or not exists(select 1 from public.membership_group_options(p_cohort)) then return null; end if;
  return to_jsonb(setting) || jsonb_build_object('state','open','name',me.full_name);
end $$;

create function public.report_reapply(p_cohort text,p_payer text,p_fee integer,p_account text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare info jsonb; payment private.reapply_payments%rowtype;
begin
  if auth.uid() is null then raise exception 'login_required'; end if;
  perform 1 from public.reapply_settings where cohort=p_cohort for share;
  info := public.my_reapply(p_cohort);
  if info->>'state' is distinct from 'open' or (info->>'fee')::integer is distinct from p_fee
    or info->>'account' is distinct from p_account then raise exception 'reapply_unavailable'; end if;
  insert into private.reapply_payments(user_id,cohort,source,payer,fee)
    select auth.uid(),p_cohort,cohort,trim(p_payer),p_fee from public.profiles where id=auth.uid()
    returning * into strict payment;
  return to_jsonb(payment) || jsonb_build_object('name',info->>'name');
end $$;

create function public.admin_reapply(p_id uuid default null,p_action text default 'list',p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or auth.jwt()->'app_metadata'->>'role' is distinct from 'admin' then raise exception 'admin_required'; end if;
  if p_action='count' then return (select to_jsonb(count(*)) from private.reapply_payments where confirmed_at is null); end if;
  if p_action in ('confirm','undo','note') then
    update private.reapply_payments set
      confirmed_at=case p_action when 'confirm' then now() when 'undo' then null else confirmed_at end,
      confirmed_by=case p_action when 'confirm' then auth.uid() when 'undo' then null else confirmed_by end,
      note=coalesce(p_note,note)
    where id=p_id and (p_action='note' or (application_id is null and
      ((p_action='confirm' and confirmed_at is null) or (p_action='undo' and confirmed_at is not null))));
    if not found then raise exception 'payment_changed'; end if;
  elsif p_action <> 'list' then raise exception 'invalid_action'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('name',p.full_name,'email',u.email,
    'phone',(select phone from public.membership_applications a where lower(a.email)=lower(u.email)
      and a.phone is not null order by a.id desc limit 1),
    'status',(select status from public.membership_applications where id=r.application_id))
    order by r.requested_at desc),'[]'::jsonb)
    from private.reapply_payments r join auth.users u on u.id=r.user_id join public.profiles p on p.id=r.user_id
    where p_id is null or r.id=p_id);
end $$;

-- 서버에서 확인한 로그인 계정과 입금 기록을 잠근 채 기존 신청 절차를 실행합니다.
create function public.submit_checked_application(p_user uuid,p_name text,p_email text,p_cohort text,p_birth_year integer,
  p_group_id uuid,p_phone text,p_message text,p_referral_sources text[] default null,p_referral_other text default null)
returns void language plpgsql security definer set search_path='' as $$
declare member_id uuid; payment_id uuid;
begin
  select u.id into member_id from auth.users u join public.profiles p on p.id=u.id
    where lower(u.email)=lower(trim(p_email)) and p.cohort is not null;
  if member_id is null then
    select claimed_by into member_id from public.member_invitations where lower(trim(email))=lower(trim(p_email));
  end if;
  if member_id is not null then
    select id into payment_id from private.reapply_payments where user_id=member_id and user_id=p_user and cohort=p_cohort
      and confirmed_at is not null and application_id is null for update;
    if not found then raise exception 'payment_required'; end if;
  end if;
  if p_referral_sources is null then
    perform public.submit_membership_application(p_name,p_email,p_cohort,p_birth_year,p_group_id,p_phone,p_message);
  else
    perform public.submit_membership_application_with_referral(p_name,p_email,p_cohort,p_birth_year,p_group_id,p_phone,p_message,p_referral_sources,p_referral_other);
  end if;
  if payment_id is not null then
    update private.reapply_payments set application_id=(select id from public.membership_applications
      where lower(email)=lower(trim(p_email)) and cohort=p_cohort and status='pending' order by id desc limit 1)
      where id=payment_id;
    if not exists(select 1 from private.reapply_payments where id=payment_id and application_id is not null) then raise exception 'missing_application'; end if;
  end if;
end $$;
revoke all on function public.my_reapply(text),public.report_reapply(text,text,integer,text),public.admin_reapply(uuid,text,text) from public,anon;
grant execute on function public.my_reapply(text),public.report_reapply(text,text,integer,text),public.admin_reapply(uuid,text,text) to authenticated;
revoke all on function public.submit_checked_application(uuid,text,text,text,integer,uuid,text,text,text[],text) from public,anon,authenticated;
grant execute on function public.submit_checked_application(uuid,text,text,text,integer,uuid,text,text,text[],text) to service_role;
