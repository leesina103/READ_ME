-- 입금 신고 전 신청 시점을 보존하고, 신고 후에도 같은 관리 링크를 사용합니다.
create table private.reapply_signups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  cohort text not null references public.reapply_settings,
  source text not null,
  phone text not null check(phone ~ '^01[016789][0-9]{7,8}$'),
  signed_at timestamptz not null default now(),
  unique(user_id,cohort)
);
alter table private.reapply_signups enable row level security;
revoke all on private.reapply_signups from public,anon,authenticated;

create or replace function public.my_reapply(p_cohort text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  me public.profiles%rowtype;
  setting jsonb;
  payment private.reapply_payments%rowtype;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(public.has_active_membership(),false) then return null; end if;
  select * into me from public.profiles where id=auth.uid();
  if me.cohort is null or me.onboarding_completed_at is null then return null; end if;
  select * into payment from private.reapply_payments where user_id=auth.uid() and cohort=p_cohort;
  if found then
    result := jsonb_build_object('state',case when payment.application_id is not null then
      (select status from public.membership_applications where id=payment.application_id)
      when payment.confirmed_at is not null then case when exists(select 1 from public.membership_group_options(p_cohort)) then 'confirmed' else 'scheduling' end else 'waiting' end,
      'cohort',p_cohort,'payer',payment.payer,'fee',payment.fee);
    if result->>'state' = 'confirmed' then
      -- 현재 로그인한 회원과 연결된 승인 기록만 신청서에 채웁니다.
      select jsonb_build_object('name',coalesce(nullif(trim(me.full_name),''),a.name),
        'phone',a.phone,'birthYear',a.birth_year) into setting
      from auth.users u left join lateral (
        select prev.name,prev.phone,prev.birth_year from public.membership_applications prev
        where prev.status='approved' and prev.cohort=me.cohort and lower(prev.email)=lower(u.email)
          and (exists(select 1 from public.member_invitations i where i.claimed_by=u.id and lower(i.email)=lower(u.email))
            or exists(select 1 from private.reapply_payments r where r.user_id=u.id and r.application_id=prev.id))
        order by prev.id desc limit 1
      ) a on true where u.id=me.id;
      result := result || jsonb_build_object('defaults',setting);
    end if;
    return result;
  end if;
  if me.cohort !~ '^[0-9]+기$' or p_cohort !~ '^[0-9]+기$'
     or rtrim(me.cohort,'기')::int >= rtrim(p_cohort,'기')::int
     or exists(select 1 from private.cohort_transitions where user_id=auth.uid()) then return null; end if;
  setting := public.invitation_terms(p_cohort);
  if setting is null then
    if public.recruitment_open(p_cohort) then return jsonb_build_object('state','preparing','cohort',p_cohort); end if;
    return null;
  end if;
  return setting || jsonb_build_object('state','open','name',coalesce(nullif(trim(me.full_name),''),me.display_name),
    'signed_at',(select signed_at from private.reapply_signups where user_id=me.id and cohort=p_cohort),
    'phone',(select a.phone from public.membership_applications a join auth.users u on u.id=me.id
      where a.status='approved' and a.cohort=me.cohort and lower(a.email)=lower(u.email)
      and (exists(select 1 from public.member_invitations i where i.claimed_by=me.id and lower(i.email)=lower(u.email))
        or exists(select 1 from private.reapply_payments r where r.user_id=me.id and r.application_id=a.id))
      order by a.id desc limit 1));
end $$;

create function public.signup_reapply(p_cohort text,p_phone text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare info jsonb; signup private.reapply_signups%rowtype;
begin
  perform 1 from public.reapply_settings where cohort=p_cohort for share;
  info := public.my_reapply(p_cohort);
  if info->>'state' is distinct from 'open' or not public.recruitment_open(p_cohort) then return null; end if;
  insert into private.reapply_signups(user_id,cohort,source,phone)
    select id,p_cohort,cohort,p_phone from public.profiles where id=auth.uid()
    on conflict(user_id,cohort) do nothing returning * into signup;
  if not found then return jsonb_build_object('duplicate',true); end if;
  return jsonb_build_object('id',signup.id,'name',info->>'name','signed_at',signup.signed_at,'fee',info->'fee');
end $$;

create or replace function public.report_reapply(p_cohort text,p_payer text,p_fee integer,p_account text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare info jsonb; payment private.reapply_payments%rowtype;
begin
  if auth.uid() is null then raise exception 'login_required'; end if;
  perform 1 from public.reapply_settings where cohort=p_cohort for share;
  info := public.my_reapply(p_cohort);
  if info->>'signed_at' is null or info->>'state' is distinct from 'open' or (info->>'fee')::integer is distinct from p_fee
    or info->>'account' is distinct from p_account then raise exception 'reapply_unavailable'; end if;
  insert into private.reapply_payments(id,user_id,cohort,source,payer,fee)
    select id,user_id,cohort,source,trim(p_payer),p_fee from private.reapply_signups where user_id=auth.uid() and cohort=p_cohort
    returning * into strict payment;
  return to_jsonb(payment) || jsonb_build_object('name',info->>'name');
end $$;

create function public.admin_reapply_queue(p_count_only boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare waiting jsonb;
begin
  if auth.uid() is null or auth.jwt()->'app_metadata'->>'role' is distinct from 'admin' then raise exception 'admin_required'; end if;
  if p_count_only then
    return (select to_jsonb(count(*)) from private.reapply_signups s where not exists
      (select 1 from private.reapply_payments r where r.id=s.id));
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'source',s.source,'cohort',s.cohort,
    'name',coalesce(nullif(trim(p.full_name),''),p.display_name),'phone',s.phone,'fee',t.fee,
    'signed_at',s.signed_at,'awaiting_payment',true) order by s.signed_at desc),'[]'::jsonb) into waiting
  from private.reapply_signups s join public.profiles p on p.id=s.user_id
  join public.reapply_settings t on t.cohort=s.cohort
  where not exists(select 1 from private.reapply_payments r where r.id=s.id);
  return waiting || (select coalesce(jsonb_agg(case when s.id is null then item else
    item || jsonb_build_object('signed_at',s.signed_at,'phone',s.phone) end order by n),'[]'::jsonb)
    from jsonb_array_elements(public.admin_reapply()) with ordinality a(item,n)
    left join private.reapply_signups s on s.id=(item->>'id')::uuid);
end $$;

revoke all on function public.signup_reapply(text,text),public.admin_reapply_queue(boolean) from public,anon;
grant execute on function public.signup_reapply(text,text),public.admin_reapply_queue(boolean) to authenticated;
