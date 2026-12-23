-- 배포 전에 로그인한 회원은 다음 로그인까지 기다린다.
alter table private.notification_start add column guide_started_at timestamptz not null default now();

create function public.claim_push_guide() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if not exists (
    select 1 from auth.users u cross join private.notification_start s
    where u.id=me and u.last_sign_in_at>=s.guide_started_at
      and public.has_active_membership()
  ) then return false; end if;

  -- 기존 구독자도 처리해 두어 나중에 푸시를 꺼도 다시 권하지 않는다.
  insert into private.notification_reads(user_id,item) values(me,'guide:push')
    on conflict do nothing;
  return found and not exists(select 1 from public.member_push_devices where user_id=me);
end;
$$;
revoke all on function public.claim_push_guide() from public, anon;
grant execute on function public.claim_push_guide() to authenticated;
