-- 가이드는 일정을 수정할 수 있지만 모임 장소 변경은 운영자에게만 허용합니다.
create function private.require_venue_admin() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if (tg_op = 'INSERT' and new.venue is not null or tg_op = 'UPDATE' and old.venue is distinct from new.venue)
     and not private.is_talk_admin() then
    raise exception 'venue_admin_required' using errcode='42501';
  end if;
  return new;
end;
$$;
create trigger meeting_venue_insert_admin after insert on public.talk_meetings
for each row execute function private.require_venue_admin();
create trigger meeting_venue_admin before update of venue on public.talk_meetings
for each row execute function private.require_venue_admin();
create trigger group_region_admin before update of venue on public.talk_groups
for each row execute function private.require_venue_admin();

create function public.admin_set_meeting_venue(p_group uuid,p_cohort text,p_week integer,p_name text,p_address text,p_before text)
returns void language plpgsql security definer set search_path='' as $$
declare current_venue text;
begin
  if not private.is_talk_admin() then raise exception 'admin_required' using errcode='42501'; end if;
  perform 1 from public.talk_groups g join public.cohorts c on c.name=g.cohort
    where g.id=p_group and g.cohort=p_cohort and (c.ends_at is null or c.ends_at>now()) for update of g;
  if not found then raise exception 'group_unavailable'; end if;
  select venue into strict current_venue from public.talk_meetings where group_id=p_group and week_number=p_week for update;
  if coalesce(current_venue,'') is distinct from p_before then raise exception 'stale_venue'; end if;
  p_name:=trim(p_name); p_address:=trim(p_address);
  if p_name is null or p_address is null or (p_name='')<>(p_address='') or length(p_name)+length(p_address)>199
    or (p_name||p_address) ~ E'[\n\r]' then raise exception 'invalid_venue'; end if;
  update public.talk_meetings set venue=case when p_name<>'' then p_name||chr(10)||p_address end where group_id=p_group and week_number=p_week;
end;
$$;
revoke all on function public.admin_set_meeting_venue(uuid,text,integer,text,text,text) from public,anon;
grant execute on function public.admin_set_meeting_venue(uuid,text,integer,text,text,text) to authenticated;
