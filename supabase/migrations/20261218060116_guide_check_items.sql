create table private.guide_check_items (
  id integer generated always as identity primary key,
  item text not null default gen_random_uuid()::text,
  stage smallint not null check (stage between 0 and 5),
  label text not null check (char_length(btrim(label)) between 1 and 120),
  rounds smallint[] not null default '{1,2,3,4}',
  removed boolean not null default false
);
alter table private.guide_check_items enable row level security;
revoke all on private.guide_check_items from public, anon, authenticated;
create unique index guide_check_label on private.guide_check_items(stage, label) where not removed;

insert into private.guide_check_items (item, stage, label, rounds) values
  ('water', 0, '물', '{1,2,3,4}'),
  ('snacks', 0, '간식(사탕, 초콜릿)', '{1,2,3,4}'),
  ('trays', 0, '우드 트레이(간식·펜 올려놓는 용도) 2개', '{1,2,3,4}'),
  ('tags', 0, '가로형 집게 명찰 준비 · 닉네임 속지 인쇄', '{1,2,3,4}'),
  ('papers', 0, '인원수에 맞춰 발제문 인쇄하고 여분 챙기기', '{1,2,3,4}'),
  ('pens', 0, '펜 챙기기(여분 포함)', '{1,2,3,4}'),
  ('notes', 0, '진행 시간표와 질문을 적은 진행자용 메모', '{1,2,3,4}'),
  ('charger', 0, '휴대폰 충전기 또는 보조배터리', '{1,2,3,4}'),
  ('entry_time', 0, '장소 입실 시간 확인하기', '{1,2,3,4}'),
  ('follow_up', 0, '참여자 사전 답변 읽고 꼬리질문 메모하기', '{1,2,3,4}'),
  ('ice_prep', 0, '아이스브레이킹 질문 정하기', '{1,2,3,4}'),
  ('book', 0, '이번 회차 책 챙기기', '{1,2,3,4}'),
  ('entry_method', 0, '장소 입장 방법 확인하기', '{1,2,3,4}'),
  ('attendance', 0, '최종 참석 인원 확인하기', '{1,2,3,4}'),
  ('music', 0, '배경음악 고르기', '{1,2,3,4}'),
  ('lamp', 0, '테이블 조명 준비하기', '{1,2,3,4}'),
  ('sticky', 0, '여분 포스트잇 챙기기', '{1,2,3,4}'),
  ('room', 1, '테이블과 의자 정돈하기', '{1,2,3,4}'),
  ('seats', 1, '자리마다 이름표, 발제문, 필기구 놓기', '{1,2,3,4}'),
  ('audio', 1, '블루투스 스피커 연결하고 배경음악 재생 확인하기', '{1,2,3,4}'),
  ('lighting', 2, '물, 간식, 여분의 펜 확인하고 조명과 음악 음량 맞추기', '{1,2,3,4}'),
  ('tray_setup', 2, '간식과 여분의 펜을 트레이에 담아 테이블 양쪽에 하나씩 놓기', '{1,2,3,4}'),
  ('welcome', 3, '환영 인사와 쉬는 시간, 종료 시각 안내하기', '{1,2,3,4}'),
  ('rules', 3, '닉네임 사용과 대화 약속 안내하기', '{1,2,3}'),
  ('rules', 3, '대화 약속과 이름, 나이, 직업 등을 원하면 나눌 수 있다고 안내하기', '{4}'),
  ('intro', 3, '닉네임과 나를 표현하는 단어로 자기소개하기', '{1}'),
  ('ice', 3, '아이스브레이킹 질문 두 개 진행하기', '{1}'),
  ('first', 4, '전반부 토의 진행하기', '{1,2,3,4}'),
  ('pause', 4, '쉬기 전에 다시 모일 시각 알리기', '{1,2,3,4}'),
  ('second', 4, '후반부 토의 진행하기', '{1,2,3,4}'),
  ('reflection', 5, '새로 들은 관점과 실천할 일이나 질문을 적고 소감 나누기', '{1,2,3,4}'),
  ('online', 5, '온라인 실천 기록 방법 안내하기', '{1,2,3,4}'),
  ('next', 5, '다음 모임 날짜와 시간 확인하기', '{1,2,3}'),
  ('practice', 3, '지난 모임 이후 시도해 본 일 나누기', '{2,3,4}'),
  ('ice', 3, '아이스브레이킹 질문 하나 골라 진행하기', '{2,3,4}'),
  ('thanks', 5, '네 번의 모임을 돌아보고 감사 인사 전하기', '{4}');

create function public.guide_check_items() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(i) - 'removed' order by stage,id),'[]')
  from private.guide_check_items i
  where not removed and (private.is_talk_admin() or public.my_guide_status()='active');
$$;

create function public.edit_guide_check_item(p_id integer, p_stage integer, p_label text, p_remove boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.is_talk_admin() then raise exception 'admin_required' using errcode='42501'; end if;
  if p_remove then
    update private.guide_check_items set removed=true where id=p_id and not removed;
  elsif p_id is null then
    insert into private.guide_check_items(stage,label) values(p_stage,btrim(p_label));
  else
    update private.guide_check_items set stage=p_stage,label=btrim(p_label) where id=p_id and not removed;
  end if;
  if not found then raise exception 'missing_item'; end if;
end;
$$;
revoke all on function public.guide_check_items(), public.edit_guide_check_item(integer,integer,text,boolean) from public, anon;
grant execute on function public.guide_check_items(), public.edit_guide_check_item(integer,integer,text,boolean) to authenticated;

-- 기존 완료 기록은 보존하고, 새 체크는 해당 회차에 표시되는 항목만 허용한다.
alter table private.guide_checks drop constraint guide_checks_item_check;
create or replace function public.set_guide_check(p_group uuid,p_week integer,p_item text,p_checked boolean)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare stamp timestamptz;
begin
  if private.is_talk_admin() or not private.can_guide(p_group) or not exists (
    select 1 from public.talk_groups g join public.cohorts c on c.name=g.cohort
    where g.id=p_group and (c.ends_at is null or c.ends_at>now())
  ) then raise exception 'guide_required' using errcode='42501'; end if;
  if p_checked is null or p_week not in (1,3,5,7) or not exists (
    select 1 from private.guide_check_items where item=p_item and not removed and (p_week+1)/2=any(rounds)
  ) then raise exception 'invalid_check'; end if;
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
