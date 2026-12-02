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
  where g.cohort=p_cohort and g.application_open and c.application_open
    and (c.ends_at is null or c.ends_at>now())
    and trim(g.venue)<>''
    and (select count(*) from public.talk_meetings m where m.group_id=g.id and m.starts_at>now())=4
    and private.talk_reserved_count(g.id)<6
  order by (select min(m.starts_at) from public.talk_meetings m where m.group_id=g.id),coalesce(nullif(trim(p.display_name),''),''),g.id;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_membership_applications()
 RETURNS TABLE(id bigint, name text, email text, phone text, cohort text, birth_year smallint, message text, status text, admin_note text, created_at timestamp with time zone, reviewed_at timestamp with time zone, group_id uuid, host_name text, venue text, duration_minutes integer, meetings jsonb, referral_sources text[], referral_other text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_talk_admin() then raise exception 'admin_required'; end if;
  return query select a.id,a.name,a.email,a.phone,a.cohort,a.birth_year,a.message,a.status,a.admin_note,a.created_at,a.reviewed_at,
    a.group_id,nullif(trim(p.display_name),''),g.venue,g.duration_minutes,
    (select jsonb_agg(jsonb_build_object('week_number',m.week_number,'starts_at',m.starts_at) order by m.week_number) from public.talk_meetings m where m.group_id=g.id),a.referral_sources,a.referral_other
    from public.membership_applications a left join public.talk_groups g on g.id=a.group_id
    left join public.guide_assignments ga on ga.group_id=g.id
    left join public.guide_accounts account on account.user_id=ga.user_id and account.status='active'
    left join public.profiles p on p.id=account.user_id
    where a.archived_at is null order by case a.status when 'pending' then 0 when 'approved' then 1 else 2 end,a.created_at desc;
end;
$function$;
