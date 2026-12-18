-- 탈퇴 검토에 필요한 구조만 먼저 준비합니다. 기수 전환과 재예약 기능은 별도로 적용합니다.
create table if not exists private.cohort_transitions (
  id uuid unique not null default gen_random_uuid(),
  user_id uuid primary key references public.profiles(id) on delete cascade,
  source_cohort text not null references public.cohorts(name),
  target_cohort text not null references public.cohorts(name),
  group_id uuid,
  application_id bigint unique references public.membership_applications(id),
  as_guide boolean not null,
  failed_at timestamptz,
  foreign key (group_id, target_cohort) references public.talk_groups(id, cohort) on delete restrict,
  check (source_cohort <> target_cohort),
  check (application_id is not null or (as_guide and group_id is not null))
);
alter table private.cohort_transitions enable row level security;
revoke all on private.cohort_transitions from public, anon, authenticated;
alter table public.interview_applications add column if not exists no_show boolean not null default false;

-- 파기 내역에는 개인 식별 정보나 예약 ID를 남기지 않습니다.
create table private.disposal_history (
  disposed_at timestamptz not null default now(),
  total integer not null check (total > 0)
);
alter table private.disposal_history enable row level security;
revoke all on private.disposal_history from public, anon, authenticated;

-- 화면과 최종 처리에서 같은 기준을 적용합니다. 기한은 무단 불참 제한과 동일한 서울 날짜 기준입니다.
create view private.disposal_review as
select
  'i:' || a.id || ':' || a.xmin::text || ':' || s.xmin::text as token,
  a.id as booking_id, null::bigint as application_id,
  case when a.no_show then 'absent' when a.status='cancelled' then 'cancelled' else 'past' end as kind,
  a.name, right(a.phone,4) as suffix, s.starts_at as event_at, null::text as cohort,
  case when a.no_show then ((s.starts_at at time zone 'Asia/Seoul')::date + interval '3 months') at time zone 'Asia/Seoul' end as hold_until,
  coalesce(c.value->>'status'='cancelled' and d.value->>'status'='cancelled'
    and (d.value->>'version')::timestamptz=a.updated_at, false) as synced
from public.interview_applications a
join public.interview_slots s on s.id=a.slot_id
left join public.operations_state c on c.key='calendar:'||a.id
left join public.operations_state d on d.key='interview-document:'||a.id
where a.status='cancelled' or (a.status='booked' and s.starts_at<now() and (
  a.no_show or not exists (select 1 from public.membership_applications m
    where m.phone=a.phone and m.status in ('approved','pending'))))
union all
select 'a:' || m.id || ':' || m.xmin::text, null::uuid, m.id, 'rejected',
  m.name, right(m.phone,4), m.reviewed_at, m.cohort, null::timestamptz, false
from public.membership_applications m
where m.status='rejected' and m.reviewed_at is not null
  and not exists (select 1 from private.cohort_transitions t where t.application_id=m.id);
revoke all on private.disposal_review from public, anon, authenticated;

create function public.admin_disposal_overview(p_count_only boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if (auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception 'admin_required'; end if;
  if p_count_only then
    return to_jsonb((select count(*) from private.disposal_review where hold_until is null or hold_until<=now()));
  end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
      'token',token,'kind',kind,'name',name,'suffix',suffix,'date',event_at,'cohort',cohort,
      'hold',case when hold_until>now() then hold_until end,'synced',synced
    ) order by event_at,token) from private.disposal_review),'[]'::jsonb),
    'history', coalesce((select jsonb_agg(h order by h.disposed_at desc) from
      (select * from private.disposal_history order by disposed_at desc limit 10) h),'[]'::jsonb)
  );
end;
$$;

create function public.admin_dispose_records(p_tokens text[],p_checks text[],p_confirm text)
returns integer language plpgsql security definer set search_path='' as $$
declare
  n integer := cardinality(p_tokens);
  bookings uuid[];
  applications bigint[];
  removed integer;
  removed_apps integer;
begin
  if (auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception 'admin_required'; end if;
  if n is null or n not between 1 and 100 or p_confirm is distinct from (n || '건 파기')
     or not coalesce(p_checks @> array['closed','notion','google','mail','retention'],false)
    then raise exception 'confirmation_required'; end if;
  -- 외부 일정 동기화 중이면 완료 후 다시 확인합니다.
  lock table public.operations_worker_lock in share mode;
  if exists(select 1 from public.operations_worker_lock where expires_at>clock_timestamp())
    then raise exception 'worker_busy'; end if;
  -- 짧은 파기 트랜잭션 동안 재신청, 상태 변경과 기수 전환을 직렬화합니다.
  lock table public.interview_slots, public.interview_applications, public.membership_applications,
    private.cohort_transitions in share row exclusive mode nowait;
  select array_agg(booking_id) filter(where booking_id is not null),
         array_agg(application_id) filter(where application_id is not null)
    into bookings,applications
    from private.disposal_review
    where token=any(p_tokens) and (hold_until is null or hold_until<=now())
      and (kind<>'past' or 'nonmember'=any(p_checks))
      and (kind<>'cancelled' or synced or 'manual'=any(p_checks));
  if coalesce(cardinality(bookings),0)+coalesce(cardinality(applications),0)<>n
    then raise exception 'selection_changed'; end if;
  delete from public.operations_state o using unnest(bookings) as b(id)
    where o.key in ('calendar:'||b.id,'booking:'||b.id,'interview-document:'||b.id,
      'calendar-error:'||b.id,'notion-version:'||b.id);
  delete from public.interview_applications where id=any(bookings);
  get diagnostics removed = row_count;
  delete from public.membership_applications where id=any(applications) and status='rejected';
  get diagnostics removed_apps = row_count;
  if removed+removed_apps<>n then raise exception 'selection_changed'; end if;
  insert into private.disposal_history(total) values(n);
  return n;
end;
$$;
revoke execute on function public.admin_disposal_overview(boolean), public.admin_dispose_records(text[],text[],text) from public,anon,authenticated;
grant execute on function public.admin_disposal_overview(boolean), public.admin_dispose_records(text[],text[],text) to authenticated;

-- 운영 메일은 검토 가능한 건수만 조회합니다.
create function public.operations_disposal_count() returns integer
language sql stable security definer set search_path='' as $$
  select count(*)::integer from private.disposal_review where hold_until is null or hold_until<=now();
$$;
revoke all on function public.operations_disposal_count() from public,anon,authenticated;
grant execute on function public.operations_disposal_count() to service_role;
