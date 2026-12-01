update public.talk_followup_questions
set prompt = '이번 책에서 읽은 내용이나 모임에서 나눈 이야기를 내 일상에 적용해 본 경험이 있다면 공유해 주세요.'
where cohort = '1기' and week_number in (2, 4, 6, 8) and question_number = 2;
