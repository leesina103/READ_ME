create or replace function public.guide_checklists() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',g.id,'name',g.name,'cohort',g.cohort,'guide',p.display_name,
    'ended',coalesce(c.ends_at<=now(),false),'duration',g.duration_minutes,
    'meetings',(select jsonb_agg(jsonb_build_object(
      'week',m.week_number,'start',m.starts_at,
      'checks',coalesce((select jsonb_object_agg(k.item,k.checked_at) from private.guide_checks k
        where k.group_id=g.id and k.week_number=m.week_number and k.guide_id=a.user_id),'{}')
    ) order by m.week_number) from public.talk_meetings m where m.group_id=g.id)
  ) order by c.starts_at desc,g.name),'[]')
  from public.talk_groups g join public.cohorts c on c.name=g.cohort
  join public.guide_assignments a on a.group_id=g.id
  left join public.profiles p on p.id=a.user_id
  where private.can_guide(g.id);
$$;
