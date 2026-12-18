-- 유입 경로를 생략한 신청도 서버의 횟수 제한과 기존 신청 검사를 거칩니다.
revoke execute on function public.submit_membership_application(text,text,text,integer,uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.submit_membership_application(text,text,text,integer,uuid,text,text)
  to service_role;
