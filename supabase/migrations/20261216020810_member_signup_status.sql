-- 신청서 또는 초대의 이름과 이메일이 모두 일치할 때만 세부 안내를 구분합니다.
create function public.member_signup_status(p_email text, p_name text)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select case
       when i.claimed_at is null and i.claimed_by is null then 'invited'
       when u.id is null then 'unavailable'
       when u.email_confirmed_at is null then 'unconfirmed'
       else 'registered'
     end
     from public.member_invitations i
     left join auth.users u on u.id = i.claimed_by
       and lower(trim(u.email)) = lower(trim(i.email))
     where lower(trim(i.email)) = lower(trim(p_email)) and trim(i.name) = trim(p_name)),
    case when exists (
      select 1 from public.membership_applications a
      where lower(trim(a.email)) = lower(trim(p_email)) and trim(a.name) = trim(p_name)
        and a.status = 'pending' and a.archived_at is null
    ) then 'pending' else 'mismatch' end
  );
$$;

revoke all on function public.member_signup_status(text, text) from public, authenticated;
grant execute on function public.member_signup_status(text, text) to anon;
