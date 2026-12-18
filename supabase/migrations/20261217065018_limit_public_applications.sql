-- 공개 조회는 유지하고, 이전 버전을 포함한 쓰기 경로는 서버에서만 호출합니다.
revoke execute on function
  public.submit_interview_application(bigint,text,text),
  public.book_interview_with_management(bigint,text,text),
  public.manage_interview_booking(uuid,text,bigint),
  public.submit_membership_application(text,text,text,integer,uuid,text,text),
  public.submit_membership_application_with_referral(text,text,text,integer,uuid,text,text,text[],text)
from public, anon, authenticated;

grant execute on function
  public.book_interview_with_management(bigint,text,text),
  public.manage_interview_booking(uuid,text,bigint),
  public.submit_membership_application_with_referral(text,text,text,integer,uuid,text,text,text[],text)
to service_role;

create table private.application_limits (
  scope text not null,
  subject_hash text not null,
  used_at timestamptz not null
);
alter table private.application_limits enable row level security;
revoke all on private.application_limits from public, anon, authenticated;
create index application_limits_subject on private.application_limits(scope, subject_hash);
create index application_limits_time on private.application_limits(used_at);

create function public.take_application_quota(p_scope text, p_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  cutoff timestamptz;
  stamp timestamptz;
  maximum integer;
begin
  if p_scope is null or p_scope not in ('interview','membership','alimtalk')
     or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_quota';
  end if;
  -- 동일 대상에 대한 동시 요청은 앞선 요청의 확정 후 집계합니다.
  perform pg_advisory_xact_lock(hashtextextended(p_scope || p_hash, 0));
  stamp := clock_timestamp();
  maximum := case when p_scope = 'interview' then 3 else 5 end;
  cutoff := case when p_scope = 'alimtalk'
    then date_trunc('day', stamp, 'Asia/Seoul')
    else stamp - interval '10 minutes' end;
  delete from private.application_limits where used_at < stamp - interval '24 hours';
  if (select count(*) from private.application_limits
      where scope = p_scope and subject_hash = p_hash and used_at >= cutoff) >= maximum then
    return false;
  end if;
  insert into private.application_limits values (p_scope, p_hash, stamp);
  return true;
end;
$$;
revoke execute on function public.take_application_quota(text,text) from public, anon, authenticated;
grant execute on function public.take_application_quota(text,text) to service_role;
