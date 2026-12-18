-- Supabase가 인증번호를 관리합니다. 회원 권한은 비밀번호 설정과 함께 부여합니다.
create table private.member_signup_codes (
  invitation_id bigint primary key references public.member_invitations(id) on delete cascade,
  email text not null,
  name text not null,
  challenge_hash text not null,
  user_id uuid unique references auth.users(id) on delete cascade,
  proof_hash text,
  attempts int not null default 0,
  sent_at timestamptz not null default now(),
  window_start timestamptz not null default now(),
  sends int not null default 1
);
revoke all on private.member_signup_codes from public, anon, authenticated;

create function public.request_member_code(p_email text, p_name text, p_challenge text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  invitation bigint;
  status text := public.member_signup_status(p_email, p_name);
begin
  if status <> 'invited' then return status; end if;
  select id into invitation from public.member_invitations
    where lower(trim(email)) = p_email and trim(name) = p_name
      and claimed_at is null and claimed_by is null for update;
  if not found then return 'mismatch'; end if;

  insert into private.member_signup_codes as c (invitation_id,email,name,challenge_hash)
    values (invitation,p_email,p_name,p_challenge)
    on conflict (invitation_id) do update set
      email = excluded.email, name = excluded.name,
      challenge_hash = excluded.challenge_hash, proof_hash = null, attempts = 0, sent_at = now(),
      sends = case when c.window_start <= now()-interval '1 hour' then 1 else c.sends+1 end,
      window_start = case when c.window_start <= now()-interval '1 hour' then now() else c.window_start end
    where c.sent_at <= now()-interval '1 minute'
      and (c.sends < 5 or c.window_start <= now()-interval '1 hour')
      and (c.proof_hash is null or c.sent_at <= now()-interval '10 minutes');
  if not found then return 'limited'; end if;
  return 'sent';
end;
$$;


-- 기존 가이드 초대는 그대로 처리하고 일반 가입은 서버에서 발급한 요청과 연결합니다.
drop trigger on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row when (nullif(new.raw_user_meta_data->>'guide_token','') is not null)
  execute function public.handle_new_user();

create function private.start_member_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.member_signup_codes set user_id = new.id
    where user_id is null and email = lower(trim(new.email))
      and challenge_hash = encode(sha256(convert_to(new.raw_user_meta_data->>'signup_request','UTF8')),'hex')
      and sent_at > now()-interval '10 minutes';
  if not found then raise exception 'member_verification_required'; end if;
  return new;
end;
$$;
create trigger start_member_signup after insert on auth.users
  for each row when (nullif(new.raw_user_meta_data->>'guide_token','') is null)
  execute function private.start_member_signup();

create function public.try_member_code(p_email text,p_name text,p_challenge text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update private.member_signup_codes set attempts=attempts+1
    where email=p_email and name=p_name and challenge_hash=p_challenge and user_id is not null
      and proof_hash is null and attempts<5 and sent_at>now()-interval '10 minutes';
  return found;
end;
$$;

create function public.confirm_member_code(p_email text,p_name text,p_challenge text,p_user uuid,p_proof text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update private.member_signup_codes set proof_hash=p_proof,sent_at=now()
    where email=p_email and name=p_name and user_id=p_user and challenge_hash=p_challenge
      and proof_hash is null and sent_at>now()-interval '10 minutes';
  return found;
end;
$$;

create function public.member_proof_user(p_email text,p_name text,p_hash text)
returns uuid language sql stable security definer set search_path = '' as $$
  select user_id from private.member_signup_codes where email=p_email and name=p_name
    and proof_hash=p_hash and sent_at>now()-interval '10 minutes';
$$;

-- 관리자 API의 비밀번호 변경과 같은 트랜잭션에서 승인 상태를 다시 확인합니다.
create function private.finish_member_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare invitation public.member_invitations%rowtype;
begin
  select i.* into invitation from public.member_invitations i
    join private.member_signup_codes c on i.id=c.invitation_id
    where c.user_id=new.id and c.email=lower(trim(new.email)) and c.email=lower(trim(i.email))
      and c.name=trim(i.name) and i.claimed_at is null and i.claimed_by is null
      and c.sent_at>now()-interval '10 minutes'
      and c.proof_hash=encode(sha256(convert_to(new.raw_app_meta_data->>'readme_finish','UTF8')),'hex')
    for update of i,c;
  if not found or new.email_confirmed_at is null or nullif(new.encrypted_password,'') is null then
    raise exception 'member_verification_required';
  end if;
  insert into public.profiles(id,full_name,display_name,cohort)
    values(new.id,invitation.name,invitation.name,invitation.cohort);
  update public.member_invitations set claimed_by=new.id,claimed_at=now() where id=invitation.id;
  delete from private.member_signup_codes where invitation_id=invitation.id;
  new.raw_app_meta_data := new.raw_app_meta_data-'readme_finish';
  new.raw_user_meta_data := new.raw_user_meta_data-'signup_request'-'readme_signup';
  return new;
end;
$$;
create trigger finish_member_signup before update of raw_app_meta_data on auth.users
  for each row when (new.raw_app_meta_data ? 'readme_finish')
  execute function private.finish_member_signup();

revoke execute on function public.request_member_code(text,text,text),public.try_member_code(text,text,text),
  public.confirm_member_code(text,text,text,uuid,text),public.member_proof_user(text,text,text),
  public.member_signup_status(text,text),public.is_member_invited(text,text) from public,anon,authenticated;
grant execute on function public.request_member_code(text,text,text),public.try_member_code(text,text,text),
  public.confirm_member_code(text,text,text,uuid,text),public.member_proof_user(text,text,text) to service_role;
