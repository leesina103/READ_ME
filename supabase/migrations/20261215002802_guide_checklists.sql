create table private.guide_checks (
  group_id uuid not null,
  week_number smallint not null,
  guide_id uuid not null references auth.users on delete cascade,
  item text not null check (item in ('water','tags','papers','pens','notes','audio','arrival','room','seats',
    'lighting','welcome','rules','intro','practice','ice','first','pause','second','reflection','online','next','thanks')),
  checked_at timestamptz not null default now(),
  primary key (group_id, week_number, guide_id, item),
  foreign key (group_id, week_number) references public.talk_meetings on delete cascade
);
alter table private.guide_checks enable row level security;
revoke all on private.guide_checks from public, anon, authenticated;

create function public.guide_checklists() returns jsonb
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
  left join public.guide_assignments a on a.group_id=g.id
  left join public.profiles p on p.id=a.user_id
  where private.can_guide(g.id);
$$;

create function public.set_guide_check(p_group uuid,p_week integer,p_item text,p_checked boolean)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare stamp timestamptz;
begin
  if private.is_talk_admin() or not private.can_guide(p_group) or not exists (
    select 1 from public.talk_groups g join public.cohorts c on c.name=g.cohort
    where g.id=p_group and (c.ends_at is null or c.ends_at>now())
  ) then raise exception 'guide_required' using errcode='42501'; end if;
  if p_checked is null or (p_item='intro' and p_week<>1) or (p_item='practice' and p_week=1)
    or (p_item='next' and p_week=7) or (p_item='thanks' and p_week<>7)
    then raise exception 'invalid_check'; end if;
  if p_checked then
    insert into private.guide_checks(group_id,week_number,guide_id,item)
    values(p_group,p_week,auth.uid(),p_item)
    on conflict (group_id,week_number,guide_id,item) do nothing;
    select checked_at into stamp from private.guide_checks
      where group_id=p_group and week_number=p_week and guide_id=auth.uid() and item=p_item;
  else
    delete from private.guide_checks where group_id=p_group and week_number=p_week and guide_id=auth.uid() and item=p_item;
  end if;
  return stamp;
end;
$$;
revoke all on function public.guide_checklists(),public.set_guide_check(uuid,integer,text,boolean) from public,anon;
grant execute on function public.guide_checklists(),public.set_guide_check(uuid,integer,text,boolean) to authenticated;
