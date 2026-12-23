CREATE OR REPLACE FUNCTION public.membership_group_options(p_cohort text)
 RETURNS TABLE(id uuid, host_name text, host_style text, venue text, duration_minutes integer, meetings jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select g.id,coalesce(nullif(trim(p.display_name),''),''),''::text,g.venue,g.duration_minutes,
    (select jsonb_agg(jsonb_build_object('week_number',m.week_number,'starts_at',m.starts_at) order by m.week_number)
      from public.talk_meetings m where m.group_id=g.id)
  from public.talk_groups g join public.cohorts c on c.name=g.cohort
  left join public.guide_assignments ga on ga.group_id=g.id
    left join public.guide_accounts account on account.user_id=ga.user_id and account.status='active'
    left join public.profiles p on p.id=account.user_id
  where g.cohort=p_cohort
    -- 기존 1기의 비공개 그룹은 유지하고, 2기부터는 관리자와 가이드가 저장한 실제 일정으로 판단합니다.
    and (p_cohort <> '1기' or (g.application_open and c.application_open))
    and (c.ends_at is null or c.ends_at>now())
    and trim(g.venue)<>''
    and (select count(*) from public.talk_meetings m where m.group_id=g.id and m.starts_at>now()
      and m.starts_at>=c.starts_at and (c.ends_at is null or m.starts_at<=c.ends_at))=4
    and private.talk_reserved_count(g.id)<6
  order by (select min(m.starts_at) from public.talk_meetings m where m.group_id=g.id),coalesce(nullif(trim(p.display_name),''),''),g.id;
$function$;
