-- 기존 경험담은 같은 내용을 묻는 두 번째 질문에서 이어 읽는다.
lock table public.talk_question_answers in share row exclusive mode;

do $$
begin
  if exists (select 1 from public.talk_question_answers
             where cohort = '1기' and week_number = 1 and question_number in (2, 3)) then
    raise exception '후속 질문에 답변이 있어 문항 변경 전 확인이 필요합니다.';
  end if;
end $$;

update public.talk_question_answers set question_number = 2
where cohort = '1기' and week_number = 1 and question_number = 1;

update public.talk_followup_questions
set prompt = case question_number
  when 2 then '그 대목을 읽고 떠오른 내 대화가 있나요?'
  when 3 then '그 장면으로 돌아간다면, 상대에게 어떤 한마디를 건네고 싶나요?'
end
where cohort = '1기' and week_number = 1 and question_number in (2, 3);
