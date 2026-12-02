-- 두 테스트 계정의 소개만 회원·운영자용 소개 목록에서 제외한다.
create or replace function private.has_visible_member_introduction(
  member_id uuid, introduction_word text, bio text, cohort_message text
) returns boolean
language sql immutable set search_path = ''
as $$
  select member_id not in (
    'fda730c9-a5d1-420f-8177-9a6e8fcd9f44'::uuid,
    '00616950-2f0f-40aa-9304-c6cd82700cb3'::uuid
  ) and concat_ws('', introduction_word, bio, cohort_message) ~ '[^[:space:]]';
$$;
