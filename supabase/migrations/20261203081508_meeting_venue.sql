alter table public.talk_meetings add column venue text check (length(venue) <= 200);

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
    'pending',(select count(*) from public.member_invitations i where i.group_id=g.id and i.claimed_by is null),
    'audit',coalesce((select jsonb_agg(x) from (select a.created_at,p.full_name as actor,a.before_value,a.after_value from public.guide_audit a left join public.profiles p on p.id=a.actor_id where a.action='save_group' and a.target_id=g.id order by a.id desc limit 10) x),'[]'))
    from public.talk_groups g join public.cohorts c on c.name=g.cohort where g.id=p_group);
end;
$function$;

CREATE OR REPLACE FUNCTION public.guide_save_group(p_group uuid, p_details jsonb, p_before jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare g public.talk_groups%rowtype; c public.cohorts%rowtype; old_value jsonb; duration integer;
begin
  -- 권한 확인과 저장 사이에 담당 배정이 바뀌지 않도록 잠급니다.
  perform 1 from public.guide_accounts where user_id=auth.uid() and status='active' for share;
  perform 1 from public.guide_assignments where group_id=p_group and user_id=auth.uid() for share;
  if not private.can_guide(p_group) then raise exception 'guide_required' using errcode='42501'; end if;
  select * into g from public.talk_groups where id=p_group for update;
  select * into c from public.cohorts where name=g.cohort for share;
  if c.ends_at<=now() then raise exception 'cohort_ended'; end if;
  old_value:=jsonb_build_object('host_name',g.host_name,'host_style',g.host_style,'venue',g.venue,'duration_minutes',g.duration_minutes,
    'meetings',(select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('week_number',week_number,'starts_at',starts_at,'venue',venue)) order by week_number),'[]') from public.talk_meetings where group_id=p_group));
  if old_value is distinct from p_before then raise exception 'stale_group'; end if;
  duration:=(p_details->>'duration_minutes')::integer;
  if coalesce(length(trim(p_details->>'venue')),0) not between 1 and 200 or duration is null or duration not between 30 and 480 then raise exception 'invalid_details'; end if;
  if jsonb_typeof(p_details->'meetings') is distinct from 'array' then raise exception 'invalid_schedule'; end if;
  if (select array_agg(m.week_number order by m.week_number) from jsonb_to_recordset(p_details->'meetings') as m(week_number integer,starts_at timestamptz)) is distinct from array[1,3,5,7] then raise exception 'invalid_schedule'; end if;
  if exists(select 1 from jsonb_to_recordset(p_details->'meetings') as m(week_number integer,starts_at timestamptz,venue text)
    left join public.talk_meetings old on old.group_id=p_group and old.week_number=m.week_number
    where length(btrim(m.venue)) > 200 or (old.starts_at<=now() and nullif(btrim(m.venue),'') is distinct from old.venue) or m.starts_at is null or not isfinite(m.starts_at) or m.starts_at<c.starts_at or m.starts_at>c.ends_at
    or ((old.starts_at<=now() or m.starts_at<=now()) and m.starts_at is distinct from old.starts_at)) then raise exception 'invalid_schedule'; end if;
  if exists(select 1 from (select starts_at,lag(starts_at) over(order by week_number) prev from jsonb_to_recordset(p_details->'meetings') as m(week_number integer,starts_at timestamptz)) t where starts_at<=prev) then raise exception 'invalid_schedule'; end if;
  update public.talk_groups set venue=trim(p_details->>'venue'),duration_minutes=duration where id=p_group;
  insert into public.talk_meetings(group_id,week_number,starts_at,venue) select p_group,m.week_number,m.starts_at,nullif(btrim(m.venue),'') from jsonb_to_recordset(p_details->'meetings') as m(week_number smallint,starts_at timestamptz,venue text) on conflict(group_id,week_number) do update set starts_at=excluded.starts_at,venue=excluded.venue;
  insert into public.guide_audit(actor_id,action,target_id,before_value,after_value) values(auth.uid(),'save_group',p_group,old_value,p_details);
end;
$function$;
