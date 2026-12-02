-- 이미 등록된 모임은 활성 가이드 한 명과 정확히 일치할 때만 연결합니다.
do $$
declare item record; matched uuid;
begin
  for item in select id,host_name from public.activities for update loop
    select p.id into strict matched from public.profiles p
      join public.guide_accounts g on g.user_id=p.id and g.status='active'
      where trim(p.display_name)=trim(item.host_name);
    update public.activities set host_id=matched,host_name=trim(item.host_name) where id=item.id;
  end loop;
end;
$$;

-- 기존 활동 목록과 이전 배포에서도 프로필 변경을 같은 트랜잭션에서 반영합니다.
create function private.sync_activity_guide_nickname() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.activities set host_name=coalesce(nullif(trim(new.display_name),''),'미정') where host_id=new.id;
  return new;
end;
$$;
revoke all on function private.sync_activity_guide_nickname() from public,anon,authenticated;
create trigger sync_activity_guide_nickname after update of display_name on public.profiles
  for each row when (old.display_name is distinct from new.display_name)
  execute function private.sync_activity_guide_nickname();

CREATE OR REPLACE FUNCTION private.save_activity(p_id uuid, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_old public.activities; v_new public.activities;
begin
  if not private.activity_admin() then raise exception 'admin_required'; end if;
  select * into v_new from jsonb_populate_record(null::public.activities, p_data);
  -- 이전 화면에서 이름으로 저장할 때에도 실제 가이드가 한 명인 경우만 허용합니다.
  if v_new.host_id is null then
    select (array_agg(p.id))[1] into v_new.host_id from public.profiles p
      join public.guide_accounts g on g.user_id=p.id and g.status='active'
      where trim(p.display_name)=trim(v_new.host_name) having count(*)=1;
  end if;
  select nullif(trim(p.display_name),'') into v_new.host_name from public.profiles p
    where p.id=v_new.host_id and (exists(select 1 from public.guide_accounts g where g.user_id=p.id and g.status='active')
      or exists(select 1 from public.activities a where a.id=p_id and a.host_id=p.id))
    for share;
  if v_new.host_name is null then raise exception 'invalid_activity_guide'; end if;
  if v_new.status not in ('draft', 'open', 'closed') or v_new.status is null then raise exception 'invalid_activity'; end if;
  if p_id is not null then
    select * into v_old from public.activities where id = p_id for update;
    if not found or v_old.status = 'cancelled' then raise exception 'activity_unavailable'; end if;
    if exists (select 1 from public.activity_registrations where activity_id = p_id) and
      (v_old.kind, v_old.starts_at, v_old.location, v_old.fee, v_old.book_title, v_old.reading_scope, v_old.included, v_old.extra_cost, v_old.host_id)
      is distinct from (v_new.kind, v_new.starts_at, v_new.location, v_new.fee, v_new.book_title, v_new.reading_scope, v_new.included, v_new.extra_cost, v_new.host_id)
    then raise exception 'registered_details_locked'; end if;
    if v_old.status <> 'draft' and v_new.status = 'draft' then raise exception 'cannot_unpublish'; end if;
    update public.activities set host_id=v_new.host_id, host_name=v_new.host_name, kind=v_new.kind, title=v_new.title, description=v_new.description,
      starts_at=v_new.starts_at, closes_at=v_new.closes_at, location=v_new.location, capacity=v_new.capacity,
      fee=v_new.fee, book_title=v_new.book_title, reading_scope=v_new.reading_scope, included=v_new.included,
      extra_cost=v_new.extra_cost, contact=v_new.contact, status=v_new.status, updated_at=now()
    where id=p_id returning id into v_id;
  else
    if v_new.starts_at <= now() or v_new.closes_at <= now() then raise exception 'invalid_schedule'; end if;
    insert into public.activities(host_id,host_name,kind,title,description,starts_at,closes_at,location,capacity,fee,book_title,reading_scope,included,extra_cost,contact,status)
    values(v_new.host_id,v_new.host_name,v_new.kind,v_new.title,v_new.description,v_new.starts_at,v_new.closes_at,v_new.location,v_new.capacity,v_new.fee,v_new.book_title,v_new.reading_scope,v_new.included,v_new.extra_cost,v_new.contact,v_new.status)
    returning id into v_id;
  end if;
  insert into public.activity_payment_details values(v_id, p_data->>'bank_info')
    on conflict(activity_id) do update set bank_info=excluded.bank_info;
  insert into public.activity_chat_details values(v_id, p_data->>'chat_url', coalesce(p_data->>'chat_password',''))
    on conflict(activity_id) do update set chat_url=excluded.chat_url, chat_password=excluded.chat_password;
  return v_id;
end;
$function$;
