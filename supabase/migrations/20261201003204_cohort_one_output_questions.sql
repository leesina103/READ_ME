-- 선택 질문에만 답하거나 이를 건너뛰어도 필수 질문의 완료 집계는 독립적으로 유지한다.
alter table public.talk_followup_questions add column is_optional boolean not null default false;

lock table public.talk_question_answers in share row exclusive mode;
do $$
begin
  if exists (select 1 from public.talk_question_answers where cohort='1기' and week_number in (2,4,6,8)) then
    raise exception '기존 아웃풋 답변을 확인한 뒤 질문을 변경해 주세요.';
  end if;
end $$;

update public.talk_followup_questions set prompt = case question_number
  when 2 then '이번 책에서 읽은 내용이나 모임에서 나눈 이야기를 내 일상에 적용해 본 적이 있나요?'
  when 3 then '모임 전에 쓴 답을 다시 읽어보면, 지금은 어떤 생각이 드나요?'
end where cohort='1기' and week_number in (2,4,6,8) and question_number in (2,3);

insert into public.talk_followup_questions (cohort,week_number,question_number,prompt,is_optional)
select name,2,4,'2026년을 돌아보면 가장 먼저 떠오르는 장면은 무엇인가요?',true from public.cohorts where name='1기';

create or replace view public.completed_talk_weeks with (security_invoker=true) as
  select a.user_id,a.cohort,a.week_number from public.talk_question_answers a
  left join public.talk_followup_questions f using(cohort,week_number,question_number)
  where a.question_number=1 or f.is_optional=false
  group by a.user_id,a.cohort,a.week_number
  having count(*) = 1+(select count(*) from public.talk_followup_questions q
    where q.cohort=a.cohort and q.week_number=a.week_number and not q.is_optional);
