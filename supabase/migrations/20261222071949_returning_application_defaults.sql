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
  return setting || jsonb_build_object('state','open','name',me.full_name);
end $$;
