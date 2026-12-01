-- 1인 정원과 기존 예약을 유지하고 2026년 12월부터 2027년 말까지 예약을 엽니다.
insert into public.interview_slots as slot (starts_at, capacity, is_open)
select available_time at time zone 'Asia/Seoul', 1, true
from generate_series(timestamp '2026-12-01', timestamp '2027-12-31', interval '1 day') as days(day)
cross join lateral generate_series(
  day::date + case when extract(isodow from day) in (6, 7) then time '07:00' else time '18:00' end,
  day::date + time '21:30',
  interval '30 minutes'
) as times(available_time)
on conflict (starts_at) do update set is_open = true where not slot.is_open;

create or replace function public.list_interview_calendar_slots()
returns table (slot_id bigint, starts_at timestamptz, is_available boolean)
language sql stable security definer set search_path = ''
as $$
  select slot.id, slot.starts_at,
    slot.starts_at > now() and slot.is_open and (
      select count(*) from public.interview_applications as application
      where application.slot_id = slot.id and application.status = 'booked'
    ) < slot.capacity
  from public.interview_slots as slot
  where slot.starts_at >= timestamptz '2026-09-01 00:00:00+09'
    and slot.starts_at < timestamptz '2028-01-01 00:00:00+09'
  order by slot.starts_at;
$$;
