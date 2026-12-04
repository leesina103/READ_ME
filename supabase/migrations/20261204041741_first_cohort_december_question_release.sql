-- 첫 모임의 공개 시각이 따로 정해진 경우 1주차에만 적용한다.
alter table public.talk_meetings add column first_week_opens_at timestamptz;

create or replace function private.group_talk_week_opens_at(p_group uuid, p_week integer)
returns timestamptz language sql stable strict set search_path = '' as $$
  select coalesce(case when p_week = 1 then m.first_week_opens_at end,
    ((m.starts_at at time zone 'Asia/Seoul')::date
      + case when p_week = 1 then -14 else 1 end)::timestamp at time zone 'Asia/Seoul')
  from public.talk_meetings m
  where m.group_id = p_group and p_week between 1 and 8
    and m.week_number = case when p_week = 1 then 1
                             when p_week % 2 = 0 then p_week - 1
                             else p_week - 2 end;
$$;

update public.talk_meetings m set first_week_opens_at = timestamptz '2026-12-07 00:00:00+09'
from public.talk_groups g
where m.group_id = g.id and g.cohort = '1기' and m.week_number = 1
  and (g.name, (m.starts_at at time zone 'Asia/Seoul')::date) in (
    ('금요일 오후 1', date '2026-12-18'), ('토요일 오후 1', date '2026-12-19')
  );
