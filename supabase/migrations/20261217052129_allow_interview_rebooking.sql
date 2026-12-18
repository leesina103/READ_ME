-- 예약 이력은 결과 안내에 쓰이므로 지난 예약의 상태와 수정 시각은 유지합니다.
alter table public.interview_applications add column if not exists no_show boolean not null default false;
drop index public.interview_applications_active_phone_key;
create index interview_booked_phone_idx on public.interview_applications(phone) where status='booked';

-- 서로 다른 시간에 동시에 예약해도 같은 번호는 한 건만 받습니다.
create function private.check_interview_phone() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.phone, 7));
  if exists (
    select 1 from public.interview_applications a join public.interview_slots s on s.id=a.slot_id
    where a.phone=new.phone and a.status='booked' and a.no_show
      and (s.starts_at at time zone 'Asia/Seoul')::date + interval '3 months' > (clock_timestamp() at time zone 'Asia/Seoul')
  ) then raise exception 'interview_no_show_restricted'; end if;
  if tg_table_name='interview_applications' then
    if exists (
      select 1 from public.interview_applications a join public.interview_slots s on s.id=a.slot_id
      where a.phone=new.phone and a.id<>new.id and a.status='booked' and s.starts_at>clock_timestamp()
    ) then raise exception 'already_applied'; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.check_interview_phone() from public,anon,authenticated;
create trigger check_interview_phone before insert or update of slot_id,phone,status on public.interview_applications
  for each row when (new.status='booked') execute function private.check_interview_phone();
create trigger check_application_phone before insert on public.membership_applications
  for each row when (new.phone is not null) execute function private.check_interview_phone();

-- 시간 경과만으로 불참을 추정하지 않습니다. 운영자가 지난 예약에서 직접 확인합니다.
create function public.admin_set_interview_no_show(p_id uuid,p_no_show boolean) returns void
language plpgsql security definer set search_path='' as $$
declare target_phone text;
begin
  if (auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception 'admin_required'; end if;
  select phone into target_phone from public.interview_applications where id=p_id for update;
  if not found or p_no_show is null then raise exception 'booking_not_found'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_phone, 7));
  update public.interview_applications a set no_show=p_no_show
    from public.interview_slots s where a.id=p_id and s.id=a.slot_id and a.status='booked'
      and s.starts_at<=clock_timestamp();
  if not found then raise exception 'not_past_booking'; end if;
end;
$$;
revoke all on function public.admin_set_interview_no_show(uuid,boolean) from public,anon;
grant execute on function public.admin_set_interview_no_show(uuid,boolean) to authenticated;

drop function public.admin_list_interview_applications();
CREATE OR REPLACE FUNCTION public.admin_list_interview_applications()
 RETURNS TABLE(id uuid, name text, phone text, status text, starts_at timestamp with time zone, created_at timestamp with time zone, cancelled_at timestamp with time zone, no_show boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') <> 'admin' then
    raise exception 'admin_required';
  end if;

  return query
  select
    application.id,
    application.name,
    application.phone,
    application.status,
    slot.starts_at,
    application.created_at,
    application.cancelled_at,
    application.no_show
  from public.interview_applications as application
  join public.interview_slots as slot on slot.id = application.slot_id
  order by slot.starts_at, application.created_at;
end;
$function$;
revoke all on function public.admin_list_interview_applications() from public,anon;
grant execute on function public.admin_list_interview_applications() to authenticated;
