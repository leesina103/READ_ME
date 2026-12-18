-- 일반 회원은 승인된 이메일을 확인한 뒤에만 가입할 수 있습니다.
create table private.member_signup_codes (
  invitation_id bigint primary key references public.member_invitations(id) on delete cascade,
  email text not null,
  name text not null,
  challenge_hash text not null,
  code_hash text,
  proof_hash text,
  attempts int not null default 0,
  sent_at timestamptz not null default now(),
  window_start timestamptz not null default now(),
  sends int not null default 1
);
revoke all on private.member_signup_codes from public, anon, authenticated;

create function public.request_member_code(p_email text, p_name text, p_challenge text, p_hash text)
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

  insert into private.member_signup_codes as c (invitation_id,email,name,challenge_hash,code_hash)
    values (invitation,p_email,p_name,p_challenge,p_hash)
    on conflict (invitation_id) do update set
      email = excluded.email, name = excluded.name, code_hash = excluded.code_hash,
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

create function public.verify_member_code(p_email text, p_name text, p_challenge text, p_hash text, p_proof text)
returns text language plpgsql security definer set search_path = '' as $$
declare result text;
begin
  update private.member_signup_codes set
    attempts = attempts+1,
    proof_hash = case when code_hash = p_hash then p_proof end,
    code_hash = case when code_hash <> p_hash then code_hash end,
    sent_at = case when code_hash = p_hash then now() else sent_at end
  where email = p_email and name = p_name and challenge_hash = p_challenge and attempts < 5
    and code_hash is not null and sent_at > now()-interval '10 minutes'
  returning case when proof_hash is not null then 'verified'
                 when attempts >= 5 then 'expired' else 'invalid' end into result;
  return coalesce(result, 'expired');
end;
$$;

create function public.member_proof_valid(p_email text, p_name text, p_hash text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.member_signup_codes where email = p_email and name = p_name
      and proof_hash = p_hash and sent_at > now()-interval '10 minutes'
  );
$$;

-- 계정 생성과 인증 증명 소진을 같은 트랜잭션에서 처리합니다.
create function private.require_member_verification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if nullif(new.raw_user_meta_data->>'guide_token','') is not null then return new; end if;
  delete from private.member_signup_codes c using public.member_invitations i
    where c.invitation_id = i.id and c.email = lower(trim(i.email)) and c.name = trim(i.name)
      and i.claimed_at is null and i.claimed_by is null
      and c.email = lower(trim(new.email)) and c.name = trim(new.raw_user_meta_data->>'display_name')
      and c.sent_at > now()-interval '10 minutes'
      and c.proof_hash = encode(sha256(convert_to(new.raw_user_meta_data->>'member_proof','UTF8')),'hex');
  if not found then raise exception 'member_verification_required'; end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'member_proof';
  return new;
end;
$$;

create trigger require_member_verification before insert on auth.users
  for each row execute function private.require_member_verification();

revoke execute on function public.member_proof_valid(text,text,text), public.request_member_code(text,text,text,text),
  public.verify_member_code(text,text,text,text,text), public.member_signup_status(text,text),
  public.is_member_invited(text,text) from public, anon, authenticated;
grant execute on function public.member_proof_valid(text,text,text), public.request_member_code(text,text,text,text),
  public.verify_member_code(text,text,text,text,text) to service_role;
