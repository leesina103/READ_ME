update public.talk_followup_questions
set prompt = case question_number
  when 2 then '누군가와 이야기하다가 ‘이 사람은 내 생각을 정말 궁금해하는구나’ 하고 느낀 적이 있나요?'
  when 3 then '누군가 내 고민을 듣고 해결책을 건넬 때, 언제는 고맙고 언제는 부담스러운가요?'
end
where cohort = '1기' and week_number = 1 and question_number in (2, 3);
