-- 기존 세션은 다음 로그인부터 기기별 안내를 시작한다.
update private.notification_start set guide_started_at=now();

create function public.push_guide_account() returns uuid
language sql stable security definer set search_path='' as $$
  select u.id from auth.users u cross join private.notification_start s
  where u.id=auth.uid() and u.last_sign_in_at>=s.guide_started_at
    and public.has_active_membership();
$$;
revoke all on function public.push_guide_account() from public,anon;
grant execute on function public.push_guide_account() to authenticated;
