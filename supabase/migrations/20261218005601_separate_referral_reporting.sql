-- 신청서와 별도로 기수·경로별 선택 수만 누적합니다. 빈 경로는 응답한 신청서 수입니다.
create table private.referral_totals (
  cohort text not null references public.cohorts(name) on update cascade,
  source text not null,
  total bigint not null check(total>0),
  primary key(cohort,source)
);
alter table private.referral_totals enable row level security;
revoke all on private.referral_totals from public,anon,authenticated;

-- 집계와 트리거 등록 사이에 새 신청이 누락되지 않게 합니다.
lock table public.membership_applications in share row exclusive mode nowait;

-- 기존 신청서도 최초 한 번만 집계합니다. 기타에 적은 문장과 신청자 식별자는 복사하지 않습니다.
insert into private.referral_totals
select a.cohort,src,count(*) from public.membership_applications a
cross join lateral unnest(array_prepend('',a.referral_sources)) src
where a.referral_sources is not null group by a.cohort,src;

create function private.count_referral() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and old.referral_sources is not null then return new; end if;
  -- 마감과 동시에 접수되는 경우에도 이미 닫힌 기수에 원문이 남지 않도록 합니다.
  perform 1 from public.cohorts where name=new.cohort and application_open
    and (ends_at is null or ends_at>now()) for share;
  if not found then raise exception 'application_group_unavailable'; end if;
  insert into private.referral_totals as t(cohort,source,total)
    select distinct new.cohort,src,1 from unnest(array_prepend('',new.referral_sources)) src order by 2
    on conflict(cohort,source) do update set total=t.total+1;
  return new;
end;
$$;
create trigger count_application_referral after insert or update of referral_sources on public.membership_applications
  for each row when (new.referral_sources is not null) execute function private.count_referral();

create function private.clear_closed_referrals(p_cohort text default null) returns void
language sql security definer set search_path='' as $$
  update public.membership_applications a set referral_sources=null,referral_other=null
    from public.cohorts c where c.name=a.cohort and (p_cohort is null or c.name=p_cohort)
    and (not c.application_open or c.ends_at<=now()) and a.referral_sources is not null;
$$;
revoke all on function private.clear_closed_referrals(text) from public,anon,authenticated;

create function private.on_referral_close() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.clear_closed_referrals(new.name);
  return new;
end;
$$;
create trigger clear_referral_on_close after update of application_open,ends_at on public.cohorts
  for each row when (not new.application_open or new.ends_at<=now()) execute function private.on_referral_close();
select private.clear_closed_referrals();
-- 종료일이 지난 경우에는 접수 스위치를 따로 끄지 않아도 정리합니다.
select cron.schedule('readme-clear-closed-referrals','10 * * * *','select private.clear_closed_referrals()');

create function public.admin_referral_totals() returns table(cohort text,source text,total bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if (auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception 'admin_required'; end if;
  return query select t.cohort,t.source,t.total from private.referral_totals t order by t.total desc,t.source;
end;
$$;
revoke all on function public.admin_referral_totals() from public,anon,authenticated;
grant execute on function public.admin_referral_totals() to authenticated;
