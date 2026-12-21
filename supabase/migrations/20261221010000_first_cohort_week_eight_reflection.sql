insert into public.talk_followup_questions (cohort, week_number, question_number, prompt, is_optional)
select name, 8, 4, '처음 독서모임에 참여하기 전의 나와 지금의 나를 비교해 보면, 달라진 점이 있나요?

책을 읽는 방식이나 사람을 대하는 태도, 나 자신을 바라보는 시선처럼 사소한 변화도 좋습니다.', false
from public.cohorts where name = '1기';
