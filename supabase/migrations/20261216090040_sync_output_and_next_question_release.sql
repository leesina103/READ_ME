-- 실천 기록과 다음 사전 질문은 직전 모임에 지정한 시각에 함께 연다.
create or replace function private.group_talk_week_opens_at(p_group uuid, p_week integer)
returns timestamptz language sql stable strict set search_path = '' as $$
  select coalesce(case when p_week = 1 then m.first_week_opens_at else m.output_opens_at end,
    ((m.starts_at at time zone 'Asia/Seoul')::date
      + case when p_week = 1 then -14 else 1 end)::timestamp at time zone 'Asia/Seoul')
  from public.talk_meetings m
  where m.group_id = p_group and p_week between 1 and 8
    and m.week_number = case when p_week = 1 then 1
                             when p_week % 2 = 0 then p_week - 1
                             else p_week - 2 end;
$$;
