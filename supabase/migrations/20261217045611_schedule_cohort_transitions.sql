-- 현재 기수의 초대·참여 이력·권한은 종료일까지 그대로 두고 다음 모임의 자리만 확보합니다.
create table if not exists private.cohort_transitions (
  id uuid unique not null default gen_random_uuid(),
  user_id uuid primary key references public.profiles(id) on delete cascade,
  source_cohort text not null references public.cohorts(name),
  target_cohort text not null references public.cohorts(name),
  group_id uuid,
  application_id bigint unique references public.membership_applications(id),
  as_guide boolean not null,
  failed_at timestamptz,
  foreign key (group_id, target_cohort) references public.talk_groups(id, cohort) on delete restrict,
  check (source_cohort <> target_cohort),
  check (application_id is not null or (as_guide and group_id is not null))
);
alter table private.cohort_transitions enable row level security;
revoke all on private.cohort_transitions from public, anon, authenticated;
create unique index cohort_transition_guide on private.cohort_transitions(group_id) where as_guide;

-- 승인·초대·직접 배정 모두 모임 잠금을 잡은 뒤 같은 기준으로 정원을 검사합니다.
create function private.seats_taken(p_group uuid, except_user uuid, except_invitation bigint)
returns integer language sql volatile security definer set search_path='' as $$
  select ((select count(*) from public.talk_group_members where group_id=p_group and user_id is distinct from except_user)
    + (select count(*) from public.member_invitations where group_id=p_group and claimed_by is null and id is distinct from except_invitation)
    + (select count(*) from private.cohort_transitions where group_id=p_group))::integer;
$$;
revoke all on function private.seats_taken(uuid,uuid,bigint) from public,anon,authenticated;

create or replace function private.talk_reserved_count(p_group uuid)
returns integer language sql stable security definer set search_path='' as $$
  select private.seats_taken(p_group,null,null);
$$;

create function private.reserve_next_cohort(p_user uuid, p_target text, p_group uuid, p_application bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  current_term public.cohorts%rowtype;
  target_term public.cohorts%rowtype;
  existing private.cohort_transitions%rowtype;
begin
  perform 1 from public.profiles where id=p_user for update;
  if not found then raise exception 'member_profile_not_found'; end if;
  select * into current_term from public.cohorts where name=(select cohort from public.profiles where id=p_user) for share;
  if current_term.name is null or current_term.name=p_target then return false; end if;
  select * into target_term from public.cohorts where name=p_target for share;
  if not found or target_term.ends_at<=now() or target_term.starts_at<=current_term.starts_at then
    raise exception 'invalid_cohort_transition';
  end if;
  select * into existing from private.cohort_transitions where user_id=p_user for update;
  if found then
    if existing.target_cohort<>p_target or existing.group_id is distinct from p_group
       or (p_application is not null and existing.application_id is not null) then
      raise exception 'transition_conflict';
    end if;
    -- 같은 모임의 회원 승인과 가이드 예약은 한 자리만 사용합니다.
    update private.cohort_transitions set as_guide=as_guide or p_application is null,
      application_id=coalesce(application_id,p_application) where user_id=p_user;
    return true;
  end if;
  if current_term.ends_at<=now() then return false; end if;
  if p_group is not null then
    perform 1 from public.talk_groups where id=p_group and cohort=p_target for update;
    if not found then raise exception 'group_unavailable'; end if;
    if private.seats_taken(p_group,null,null)>=6 then raise exception 'talk_group_full'; end if;
  end if;
  insert into private.cohort_transitions(user_id,source_cohort,target_cohort,group_id,application_id,as_guide)
    values(p_user,current_term.name,p_target,p_group,p_application,p_application is null);
  return true;
end;
$$;
revoke all on function private.reserve_next_cohort(uuid,text,uuid,bigint) from public,anon,authenticated;

-- 예약 한 건을 실제 배정으로 바꾸는 동안에는 다른 요청이 그 자리를 가져갈 수 없습니다.
create function private.activate_cohort_transitions()
returns integer language plpgsql security definer set search_path='' as $$
declare
  item private.cohort_transitions%rowtype;
  completed integer := 0;
begin
  for item in select t.* from private.cohort_transitions t
      join public.cohorts c on c.name=t.source_cohort where c.ends_at<=now()
        and (t.failed_at is null or t.failed_at<=now()-interval '1 hour')
      order by t.user_id for update of t skip locked
  loop
    begin
      perform 1 from public.cohorts where name=item.source_cohort and ends_at<=now() for share;
      if not found then continue; end if;
      perform 1 from public.cohorts where name=item.target_cohort and (ends_at is null or ends_at>now()) for share;
      if not found then raise exception 'target_ended'; end if;
      perform 1 from public.profiles where id=item.user_id and cohort=item.source_cohort for update;
      if not found then raise exception 'cohort_changed'; end if;
      perform 1 from public.talk_groups where id=item.group_id for update;
      delete from private.cohort_transitions where user_id=item.user_id;
      if item.as_guide then
        perform private.connect_guide_membership(item.user_id,item.group_id);
        insert into public.guide_accounts(user_id,status) values(item.user_id,'active')
          on conflict(user_id) do update set status='active',updated_at=now();
        delete from public.guide_assignments where user_id=item.user_id;
        insert into public.guide_assignments(group_id,user_id) values(item.group_id,item.user_id);
      else
        update public.profiles set cohort=item.target_cohort where id=item.user_id;
        update public.member_invitations i set cohort=item.target_cohort,group_id=item.group_id,name=a.name
          from public.membership_applications a where a.id=item.application_id and a.status='approved'
          and i.claimed_by=item.user_id and lower(trim(i.email))=lower(trim(a.email));
        if not found then raise exception 'invitation_claim_invalid'; end if;
      end if;
      completed := completed+1;
    exception when others then
      -- 한 건이 실패해도 자리를 보존하고 다른 회원은 정상 처리합니다.
      update private.cohort_transitions set failed_at=now() where user_id=item.user_id;
      raise warning '기수 전환 실패 (%) %',sqlstate,sqlerrm;
    end;
  end loop;
  return completed;
end;
$$;
revoke all on function private.activate_cohort_transitions() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.check_talk_group_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform 1 from public.talk_groups where id=new.group_id for update;
  if private.seats_taken(new.group_id,new.user_id,null)>=6
    then raise exception 'talk_group_full'; end if;
  if not exists(select 1 from public.profiles where id=new.user_id and cohort=new.cohort)
    then raise exception 'current_cohort_required'; end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.connect_invitation_talk_group()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.group_id is not null then
    perform 1 from public.talk_groups where id=new.group_id for update;
    if new.claimed_by is null then
      if private.seats_taken(new.group_id,null,new.id)>=6
        then raise exception 'talk_group_full'; end if;
    else
      insert into public.talk_group_members(user_id,cohort,group_id) values(new.claimed_by,new.cohort,new.group_id)
        on conflict(user_id,cohort) do update set group_id=excluded.group_id;
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_membership_application(p_application_id bigint, p_decision text, p_admin_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  scheduled boolean := false;
  application public.membership_applications%rowtype;
  invitation public.member_invitations%rowtype;
begin
  if not private.is_talk_admin() then raise exception 'admin_required'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') or char_length(coalesce(p_admin_note,''))>1000
    then raise exception 'invalid_review_content'; end if;
  select * into application from public.membership_applications where id=p_application_id for update;
  if not found then raise exception 'application_not_found'; end if;
  if application.status<>'pending' then raise exception 'application_already_reviewed'; end if;
  if p_decision='approved' then
    -- 기존 선택 없는 신청은 종전처럼 승인할 수 있습니다. 신규 신청은 저장 단계에서 필수입니다.
    if application.group_id is not null then
      perform 1 from public.talk_groups g join public.cohorts c on c.name=g.cohort
        where g.id=application.group_id and (c.ends_at is null or c.ends_at>now()) for update of g;
      if not found then raise exception 'application_group_unavailable'; end if;
    end if;
    select * into invitation from public.member_invitations where lower(trim(email))=lower(trim(application.email)) for update;
    if found then
      if invitation.claimed_by is not null then
        scheduled := private.reserve_next_cohort(invitation.claimed_by,application.cohort,application.group_id,application.id);
        if not scheduled then
          update public.profiles set cohort=application.cohort where id=invitation.claimed_by;
        end if;
      elsif invitation.claimed_at is not null then raise exception 'invitation_claim_invalid'; end if;
      if not scheduled then
        update public.member_invitations set name=application.name,cohort=application.cohort,group_id=application.group_id where id=invitation.id;
      end if;
    else
      insert into public.member_invitations(name,email,cohort,group_id) values(application.name,application.email,application.cohort,application.group_id);
    end if;
  end if;
  update public.membership_applications set status=p_decision,admin_note=trim(coalesce(p_admin_note,'')),
    reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=application.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_manage_guide(p_action text, p_user uuid DEFAULT NULL::uuid, p_groups uuid[] DEFAULT '{}'::uuid[], p_invitation uuid DEFAULT NULL::uuid, p_token text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result_id uuid; old_value jsonb; target text; scheduled boolean := false;
begin
  if not private.is_talk_admin() then raise exception 'admin_required' using errcode='42501'; end if;
  if p_action='invite' then
    if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'invalid_token'; end if;
    insert into public.guide_invitations(token_value,token_hash,created_by) values(p_token,encode(sha256(convert_to(p_token,'UTF8')),'hex'),auth.uid()) returning id into result_id;
  elsif p_action='cancel_invite' then
    delete from public.guide_invitations where id=p_invitation and claimed_by is null returning id into result_id;
    if not found then raise exception 'invitation_unavailable'; end if;
  elsif p_action in ('approve','reject','revoke') then
    -- 프로필 잠금으로 동일 인물에 대한 승인/해제를 직렬화합니다.
    perform 1 from public.profiles where id=p_user for update;
    if not found or exists(select 1 from auth.users where id=p_user and raw_app_meta_data->>'role'='admin') then raise exception 'invalid_guide'; end if;
    select jsonb_build_object('status',g.status,'groups',(select jsonb_agg(group_id) from public.guide_assignments where user_id=p_user)) into old_value from public.guide_accounts g where user_id=p_user;
    if p_action='approve' then
      if not exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.id=p_user and p.onboarding_completed_at is not null and u.email_confirmed_at is not null) then raise exception 'onboarding_required'; end if;
      if coalesce(cardinality(p_groups),0)<>1 or array_position(p_groups,null) is not null then raise exception 'group_required'; end if;
      if exists(select 1 from unnest(p_groups) x where not exists(select 1 from public.talk_groups t join public.cohorts c on c.name=t.cohort where t.id=x and (c.ends_at is null or c.ends_at>now()))) then raise exception 'group_unavailable'; end if;
      select cohort into target from public.talk_groups where id=p_groups[1] for update;
      if exists(select 1 from public.guide_assignments where group_id=p_groups[1] and user_id<>p_user)
        or exists(select 1 from private.cohort_transitions where group_id=p_groups[1] and as_guide and user_id<>p_user)
        then raise exception 'group_already_assigned'; end if;
      scheduled := private.reserve_next_cohort(p_user,target,p_groups[1],null);
      if not scheduled then
        perform private.connect_guide_membership(p_user,p_groups[1]);
        insert into public.guide_accounts(user_id,status) values(p_user,'active') on conflict(user_id) do update set status='active',updated_at=now();
        delete from public.guide_assignments where user_id=p_user;
        insert into public.guide_assignments(group_id,user_id) select distinct unnest(p_groups),p_user;
      end if;
    else
      delete from private.cohort_transitions where user_id=p_user and as_guide and application_id is null;
      update private.cohort_transitions set as_guide=false where user_id=p_user and as_guide;
      update public.guide_accounts set status=case when p_action='reject' then 'rejected' else 'revoked' end,updated_at=now() where user_id=p_user;
      if not found then raise exception 'guide_not_found'; end if;
      delete from public.guide_assignments where user_id=p_user;
    end if;
    result_id:=p_user;
  else raise exception 'invalid_action'; end if;
  if p_action not in ('invite','cancel_invite') then
  insert into public.guide_audit(actor_id,action,target_id,before_value,after_value)
    values(auth.uid(),p_action,result_id,old_value,case when p_action='approve' then jsonb_build_object('groups',p_groups,'scheduled',scheduled) else null end);
  end if;
  return result_id;
end;
$function$;

drop function public.admin_list_membership_applications();
CREATE OR REPLACE FUNCTION public.admin_list_membership_applications()
 RETURNS TABLE(id bigint, name text, email text, phone text, cohort text, birth_year smallint, message text, status text, admin_note text, created_at timestamp with time zone, reviewed_at timestamp with time zone, group_id uuid, host_name text, venue text, duration_minutes integer, meetings jsonb, referral_sources text[], referral_other text, active_cohort text, scheduled boolean, returning_member boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_talk_admin() then raise exception 'admin_required'; end if;
  return query select a.id,a.name,a.email,a.phone,a.cohort,a.birth_year,a.message,a.status,a.admin_note,a.created_at,a.reviewed_at,
    a.group_id,nullif(trim(p.display_name),''),g.venue,g.duration_minutes,
    (select jsonb_agg(jsonb_build_object('week_number',m.week_number,'starts_at',m.starts_at) order by m.week_number) from public.talk_meetings m where m.group_id=g.id),a.referral_sources,a.referral_other,c.name,r.application_id is not null,member.cohort is not null
    from public.membership_applications a left join public.talk_groups g on g.id=a.group_id
    left join public.guide_assignments ga on ga.group_id=g.id
    left join public.guide_accounts account on account.user_id=ga.user_id and account.status='active'
    left join public.profiles p on p.id=account.user_id
    left join public.member_invitations i on lower(trim(i.email))=lower(trim(a.email))
    left join public.profiles member on member.id=i.claimed_by
    left join public.cohorts c on c.name=member.cohort and c.name<>a.cohort and (c.ends_at is null or c.ends_at>now())
    left join private.cohort_transitions r on r.application_id=a.id
    where a.archived_at is null order by case a.status when 'pending' then 0 when 'approved' then 1 else 2 end,a.created_at desc;
end;
$function$;
revoke all on function public.admin_list_membership_applications() from public,anon;
grant execute on function public.admin_list_membership_applications() to authenticated;

CREATE OR REPLACE FUNCTION public.admin_guide_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_talk_admin() then raise exception 'admin_required' using errcode='42501'; end if;
  delete from public.guide_invitations where claimed_by is null and (revoked_at is not null or expires_at<=now());
  return jsonb_build_object(
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'nickname',p.display_name,
      'email',u.email,'member_id',(select i.id from public.member_invitations i where i.claimed_by=p.id limit 1),'ready',p.onboarding_completed_at is not null and u.email_confirmed_at is not null,
      'status',g.status,'cohort',p.cohort,'scheduled_group',r.group_id,'groups',(select coalesce(jsonb_agg(a.group_id),'[]') from public.guide_assignments a where a.user_id=p.id)) order by g.created_at desc nulls last,p.full_name)
      from public.profiles p join auth.users u on u.id=p.id left join public.guide_accounts g on g.user_id=p.id
      left join private.cohort_transitions r on r.user_id=p.id and r.as_guide
      where coalesce(u.raw_app_meta_data->>'role','')<>'admin'),'[]'),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'cohort',t.cohort,'guide_id',coalesce(a.user_id,r.user_id),'ended',coalesce(c.ends_at<=now(),false),'first_meeting_at',(select min(m.starts_at) from public.talk_meetings m where m.group_id=t.id),'duration_minutes',t.duration_minutes) order by t.cohort,t.name)
      from public.talk_groups t join public.cohorts c on c.name=t.cohort left join public.guide_assignments a on a.group_id=t.id
      left join private.cohort_transitions r on r.group_id=t.id and r.as_guide),'[]'),
    'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'expires_at',i.expires_at,'claimed',i.claimed_by is not null,'revoked',i.revoked_at is not null,'created_at',i.created_at,'can_reveal',i.claimed_by is null and i.token_value is not null,'claimed_name',p.full_name,'claimed_nickname',p.display_name) order by i.created_at desc) from public.guide_invitations i left join public.profiles p on p.id=i.claimed_by where i.claimed_by is not null or (i.revoked_at is null and i.expires_at>now())),'[]'),
    'audit',coalesce((select jsonb_agg(v) from (select a.action,a.target_id,a.created_at,p.full_name as actor,a.before_value,a.after_value,coalesce(a.context,private.guide_audit_context(a.action,a.target_id,a.before_value,a.after_value) || '{"historical_approx":true}'::jsonb) as context from public.guide_audit a left join public.profiles p on p.id=a.actor_id where a.hidden_at is null order by a.id desc limit 50) v),'[]'));
end;
$function$;

-- 운영자는 예약 명단을, 회원은 본인의 전환 안내만 조회합니다.
create function public.cohort_transitions()
returns table(id uuid, user_id uuid, display_name text, source_cohort text, target_cohort text, ends_at timestamptz,
  group_name text, as_guide boolean, failed boolean)
language sql stable security definer set search_path='' as $$
  select r.id,r.user_id,p.display_name,r.source_cohort,r.target_cohort,c.ends_at,g.name,r.as_guide,r.failed_at is not null
  from private.cohort_transitions r join public.profiles p on p.id=r.user_id
  join public.cohorts c on c.name=r.source_cohort left join public.talk_groups g on g.id=r.group_id
  where auth.uid()=r.user_id or private.is_talk_admin();
$$;
revoke all on function public.cohort_transitions() from public,anon;
grant execute on function public.cohort_transitions() to authenticated;

-- 전환 전 예약만 취소합니다. 같은 회원이 다시 예약해도 예전 화면에서는 취소할 수 없습니다.
create function public.cancel_cohort_transition(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare item private.cohort_transitions%rowtype;
begin
  if not private.is_talk_admin() then raise exception 'admin_required' using errcode='42501'; end if;
  delete from private.cohort_transitions where id=p_id returning * into item;
  if not found then raise exception 'transition_not_found'; end if;
  if item.application_id is not null then
    update public.membership_applications set status='pending',reviewed_by=null,reviewed_at=null,
      updated_at=now(),archived_at=null where id=item.application_id and status='approved';
    if not found then raise exception 'application_not_found'; end if;
  end if;
end;
$$;
revoke all on function public.cancel_cohort_transition(uuid) from public,anon;
grant execute on function public.cancel_cohort_transition(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.guide_group_detail(p_group uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.can_guide(p_group) then raise exception 'guide_required' using errcode='42501'; end if;
  return (select jsonb_build_object('id',g.id,'name',g.name,'cohort',g.cohort,'host_name',g.host_name,'host_style',g.host_style,'venue',g.venue,'duration_minutes',g.duration_minutes,'ended',coalesce(c.ends_at<=now(),false),
    'meetings',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('week_number',m.week_number,'starts_at',m.starts_at,'venue',m.venue)) order by m.week_number) from public.talk_meetings m where m.group_id=g.id),'[]'),
    'members',coalesce((select jsonb_agg(jsonb_build_object('name',p.full_name,'nickname',p.display_name) order by p.full_name) from public.talk_group_members tm join public.profiles p on p.id=tm.user_id where tm.group_id=g.id),'[]'),
    'scheduled',(select count(*) from private.cohort_transitions r where r.group_id=g.id),
    'pending',(select count(*) from public.member_invitations i where i.group_id=g.id and i.claimed_by is null),
    'audit',coalesce((select jsonb_agg(x) from (select a.created_at,p.full_name as actor,a.before_value,a.after_value from public.guide_audit a left join public.profiles p on p.id=a.actor_id where a.action='save_group' and a.target_id=g.id order by a.id desc limit 10) x),'[]'))
    from public.talk_groups g join public.cohorts c on c.name=g.cohort where g.id=p_group);
end;
$function$;

select cron.schedule('readme-cohort-transitions','* * * * *','select private.activate_cohort_transitions()');
