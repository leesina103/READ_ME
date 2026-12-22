-- 입금 요청은 이메일 없이 접수하고, 운영자가 입금을 확인할 때 전용 링크를 발급합니다.
alter table private.reapply_payments drop constraint payment_identity,
  add column request_id uuid unique,
  add column application_token uuid unique,
  add constraint payment_identity check (
    (user_id is not null and guest_name is null and guest_email is null and application_token is null)
    or (user_id is null and guest_name is not null)
  );
update private.reapply_payments set application_token=id
  where user_id is null and confirmed_at is not null and application_id is null;
drop function public.report_guest_payment(text,text,integer,text,text,text);

create or replace function public.report_guest_payment(p_cohort text,p_payer text,p_fee integer,p_account text,p_name text,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  payment private.reapply_payments%rowtype;
begin
  if p_request is null or length(trim(p_name)) not between 2 and 30 then raise exception 'invalid_payment'; end if;
  perform 1 from public.reapply_settings where cohort=p_cohort and fee=p_fee and account=p_account
    and (now() at time zone 'Asia/Seoul')::date >= opens for share;
  if not found then raise exception 'payment_unavailable'; end if;
  insert into private.reapply_payments(cohort,source,payer,fee,guest_name,request_id)
    values(p_cohort,'신규',trim(p_payer),p_fee,trim(p_name),p_request) returning * into payment;
  return jsonb_build_object('id',payment.id,'name',payment.guest_name,'source',payment.source,'cohort',payment.cohort,
    'payer',payment.payer,'fee',payment.fee,'requested_at',payment.requested_at);
end $$;

create or replace function public.admin_reapply(p_id uuid default null,p_action text default 'list',p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or auth.jwt()->'app_metadata'->>'role' is distinct from 'admin' then raise exception 'admin_required'; end if;
  if p_action='count' then return (select to_jsonb(count(*)) from private.reapply_payments where confirmed_at is null); end if;
  if p_action in ('confirm','undo','note') then
    update private.reapply_payments set
      application_token=case when p_action='undo' then null
        when p_action='confirm' and user_id is null then gen_random_uuid() else application_token end,
      confirmed_at=case p_action when 'confirm' then now() when 'undo' then null else confirmed_at end,
      confirmed_by=case p_action when 'confirm' then auth.uid() when 'undo' then null else confirmed_by end,
      note=coalesce(p_note,note)
    where id=p_id and (p_action='note' or (application_id is null and
      ((p_action='confirm' and confirmed_at is null) or (p_action='undo' and confirmed_at is not null))));
    if not found then raise exception 'payment_changed'; end if;
  elsif p_action <> 'list' then raise exception 'invalid_action'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('name',coalesce(r.guest_name,p.full_name),'email',coalesce(r.guest_email,u.email),
    'phone',(select phone from public.membership_applications a where lower(a.email)=lower(u.email)
      and a.phone is not null order by a.id desc limit 1),
    'status',(select status from public.membership_applications where id=r.application_id))
    order by r.requested_at desc),'[]'::jsonb)
    from private.reapply_payments r left join auth.users u on u.id=r.user_id left join public.profiles p on p.id=r.user_id
    where p_id is null or r.id=p_id);
end $$;

create or replace function public.submit_invited_application(p_user uuid,p_name text,p_email text,p_cohort text,p_birth_year integer,
  p_group_id uuid,p_phone text,p_message text,p_referral_sources text[],p_referral_other text,p_payment uuid)
returns void language plpgsql security definer set search_path='' as $$
declare guest_id uuid;
begin
  if p_cohort <> '1기'
     and not exists(select 1 from public.profiles where id=p_user and cohort is not null) then
    select id into guest_id from private.reapply_payments where application_token=p_payment and cohort=p_cohort
      and user_id is null and trim(guest_name)=trim(p_name) and (guest_email is null or guest_email=lower(trim(p_email))) and confirmed_at is not null and application_id is null for update;
    if not found then raise exception 'invitation_required'; end if;
  end if;
  perform public.submit_checked_application(p_user,p_name,p_email,p_cohort,p_birth_year,p_group_id,p_phone,p_message,p_referral_sources,p_referral_other);
  if guest_id is not null then
    update private.reapply_payments set guest_email=lower(trim(p_email)),application_token=null,application_id=(select id from public.membership_applications
      where lower(email)=lower(trim(p_email)) and cohort=p_cohort and status='pending' order by id desc limit 1)
      where id=guest_id;
    if not exists(select 1 from private.reapply_payments where id=guest_id and application_id is not null) then raise exception 'missing_application'; end if;
  end if;
end $$;

create function public.invitation_link_valid(p_cohort text,p_payment uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.reapply_payments where cohort=p_cohort
    and application_token=p_payment and user_id is null and confirmed_at is not null and application_id is null)
$$;
revoke all on function public.report_guest_payment(text,text,integer,text,text,uuid),public.invitation_link_valid(text,uuid) from public,anon,authenticated;
grant execute on function public.report_guest_payment(text,text,integer,text,text,uuid),public.invitation_link_valid(text,uuid) to service_role;
