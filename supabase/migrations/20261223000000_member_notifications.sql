-- 공지 원문은 운영자만 관리하고, 회원은 알림에서 읽는다.
create table public.member_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 100),
  body text not null check (length(btrim(body)) between 1 and 3000),
  created_at timestamptz not null default now()
);
alter table public.member_notices enable row level security;
revoke all on public.member_notices from public, anon, authenticated;
grant select, delete, insert(title,body) on public.member_notices to authenticated;
create policy "운영자 공지 관리" on public.member_notices for all to authenticated
  using (private.is_talk_admin()) with check (private.is_talk_admin());

-- 초안 수정이나 모집 재개로 같은 알림이 반복되지 않게 최초 공개 시각만 기록한다.
alter table public.activities add column first_opened_at timestamptz;
create function private.record_activity_open() returns trigger language plpgsql set search_path='' as $$
begin
  if new.kind='gatherings' and new.status='open' and new.first_opened_at is null
    and (tg_op='INSERT' or old.status<>'open' or old.kind<>'gatherings') then
    new.first_opened_at := now();
  end if;
  return new;
end;
$$;
create trigger record_activity_open before insert or update of status,kind on public.activities
  for each row execute function private.record_activity_open();

create table private.notification_reads (
  user_id uuid references auth.users on delete cascade,
  item text,
  primary key(user_id,item)
);
-- 기존 글은 서비스 시작일에 일괄 알림으로 뜨지 않게 한다.
create table private.notification_start as select now() as started_at;
revoke all on private.notification_reads,private.notification_start from public,anon,authenticated;

-- 회차마다 마지막 변경만 표시한다. 0은 그룹 전체의 기본 지역·소요 시간 변경이다.
create table private.meeting_changes (
  group_id uuid references public.talk_groups(id) on delete cascade,
  week_number integer,
  event_id uuid not null default gen_random_uuid(),
  changed_at timestamptz not null default now(),
  label text not null,
  primary key(group_id,week_number)
);
revoke all on private.meeting_changes from public,anon,authenticated;

create function private.record_meeting_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  gid uuid;
  w integer;
  label text;
begin
  if tg_table_name='talk_meetings' then
    gid:=new.group_id;
    w:=new.week_number;
    label:=((w+1)/2)||'회차 '||concat_ws('·',
      case when old.starts_at<>new.starts_at then '일정' end,
      case when old.venue is distinct from new.venue then '장소' end)||' 변경';
  else
    gid:=new.id;
    w:=0;
    label:='모임 '||concat_ws('·',
      case when old.venue is distinct from new.venue then '기본 지역' end,
      case when old.duration_minutes is distinct from new.duration_minutes then '소요 시간' end)||' 변경';
  end if;
  if exists(select 1 from public.talk_group_members m where m.group_id=gid) then
    insert into private.meeting_changes(group_id,week_number,label) values(gid,w,label)
    on conflict(group_id,week_number) do update set event_id=excluded.event_id,changed_at=excluded.changed_at,label=excluded.label;
  end if;
  return new;
end;
$$;
create trigger meeting_time_or_venue after update on public.talk_meetings for each row
  when (new.starts_at>now() and (old.starts_at<>new.starts_at or old.venue is distinct from new.venue))
  execute function private.record_meeting_change();
create trigger group_time_or_region after update on public.talk_groups for each row
  when (old.venue is distinct from new.venue or old.duration_minutes is distinct from new.duration_minutes)
  execute function private.record_meeting_change();

create view private.current_meeting_changes as
  select x.group_id,m.user_id,'change:'||x.event_id as item,x.label,x.changed_at,
    case when x.week_number=0 then concat_ws(' · ',g.name,nullif(g.venue,''),g.duration_minutes||'분')
      else to_char(s.starts_at at time zone 'Asia/Seoul','MM"월 "DD"일 "HH24:MI')||' · '||
        case when (s.starts_at at time zone 'Asia/Seoul')::date>(now() at time zone 'Asia/Seoul')::date+2
          then '상세 장소는 모임 이틀 전부터 확인해 주세요.'
          else coalesce(nullif(replace(trim(s.venue),chr(10),' · '),''),'장소 확정 전') end end as detail
  from private.meeting_changes x join public.talk_groups g on g.id=x.group_id
    join public.talk_group_members m on m.group_id=g.id
    join public.profiles p on p.id=m.user_id and p.cohort=g.cohort
    join public.cohorts c on c.name=g.cohort
    left join public.talk_meetings s on s.group_id=g.id and s.week_number=x.week_number
  where (c.ends_at is null or c.ends_at>now()) and (s.starts_at>now() or
    (x.week_number=0 and exists(select 1 from public.talk_meetings t where t.group_id=g.id and t.starts_at>now())));
revoke all on private.current_meeting_changes from public,anon,authenticated;

create function public.member_notifications(p_read text[] default '{}')
returns table(item text, title text, detail text, href text, posted_at timestamptz, seen boolean)
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  my_cohort text;
  since_at timestamptz;
begin
  if not public.has_active_membership() then raise exception 'membership_required' using errcode='42501'; end if;
  select p.cohort into my_cohort from public.profiles p
    join public.cohorts c on c.name=p.cohort
    join public.talk_groups g on g.cohort=c.name
    join public.talk_group_members m on m.group_id=g.id and m.user_id=p.id
    where p.id=me and (c.ends_at is null or c.ends_at>now()) and public.is_cohort_member(c.name);
  select greatest(s.started_at, now()-interval '30 days', m.started_at) into since_at
    from private.notification_start s left join public.memberships m on m.user_id=me;

  return query
  with schedule as materialized (
    select t.*,mt.venue from (select my_cohort as name where my_cohort is not null) c
    cross join lateral public.my_talk_schedule(c.name) t
    left join public.talk_meetings mt on mt.group_id=private.member_view_group(c.name) and mt.week_number=t.week_number

  ), feed(k,label,info,url,ts) as (
    select 'post:'||p.id, p.display_name||case when p.category='books' then '님이 인생책을 소개했어요' else '님이 글을 나눴어요' end,
      case when p.category='books' then '『'||p.book_title||'』 · '||p.title else p.title end,
      '/membership/community/'||p.id,p.created_at
    from public.community_posts p where p.user_id<>me and p.created_at>=since_at
    union all
    select 'activity:'||a.id,'새 소모임이 열렸어요',a.title,'/membership/activities/'||a.id,a.first_opened_at
    from public.activities a where a.kind='gatherings' and a.status='open' and a.closes_at>now() and a.first_opened_at>=since_at
    union all
    select 'notice:'||n.id,'[공지] '||n.title,n.body,null,n.created_at from public.member_notices n
    union all
    select 'question:'||my_cohort||':'||week_number, my_cohort||' '||((week_number+1)/2)||'회차 사전 질문이 열렸어요',
      '질문을 읽고 내 생각을 적어 보세요.', '/membership/talk/'||replace(my_cohort,'기','')||'/'||week_number,opens_at
    from schedule where week_number%2=1 and opens_at<=now() and (due_at is null or due_at>now()) and not answered
      and (due_at is null or (due_at at time zone 'Asia/Seoul')::date>(now() at time zone 'Asia/Seoul')::date)
    union all
    select 'deadline:'||my_cohort||':'||week_number||':'||extract(epoch from due_at),
      ((week_number+1)/2)||'회차 사전 질문이 오늘 마감돼요',
      '오늘 '||to_char(due_at at time zone 'Asia/Seoul','HH24:MI')||'까지 답변을 마무리해 주세요.',
      '/membership/talk/'||replace(my_cohort,'기','')||'/'||week_number,
      greatest(opens_at,((due_at at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul')
    from schedule where week_number%2=1 and opens_at<=now() and due_at>now() and not answered
    union all
    select 'record:'||my_cohort||':'||week_number,(week_number/2)||'회차 실천 기록이 열렸어요',
      '모임에서 나눈 이야기를 일상에서 어떻게 실천했나요?',
      '/membership/talk/'||replace(my_cohort,'기','')||'/'||week_number,opens_at
    from schedule where week_number%2=0 and opens_at<=now() and (due_at is null or due_at>now()) and not answered
    union all
    select x.item,x.label,x.detail,'/my#my-confirmed-group',x.changed_at
    from private.current_meeting_changes x where x.user_id=me and x.changed_at>=since_at
    union all
    select 'meeting:'||my_cohort||':'||extract(epoch from meeting_at),
      case when (meeting_at at time zone 'Asia/Seoul')::date=(now() at time zone 'Asia/Seoul')::date
        then '오늘 독서모임이 있어요' else '내일 독서모임이 있어요' end,
      group_name||' · '||to_char(meeting_at at time zone 'Asia/Seoul','MM"월 "DD"일 "HH24:MI')||' · '||
        coalesce(nullif(replace(trim(venue),chr(10),' · '),''),'장소 확정 전'),
      '/my#my-confirmed-group',
      ((meeting_at at time zone 'Asia/Seoul')::date-1)::timestamp at time zone 'Asia/Seoul'
    from schedule where meeting_at>now()
  ), visible as materialized (
    select * from feed where ts<=now() and ts>=now()-interval '30 days'
  ), marked as (
    insert into private.notification_reads(user_id,item)
      select me,k from visible where k=any(p_read) on conflict do nothing returning notification_reads.item
  )
  select v.*, (r.item is not null or v.k in (select marked.item from marked))
    from visible v left join private.notification_reads r on r.user_id=me and r.item=v.k
    order by v.ts desc,v.k;
end;
$$;
revoke all on function public.member_notifications(text[]) from public,anon;
grant execute on function public.member_notifications(text[]) to authenticated;

-- 푸시 주소와 기기 키는 서버에서만 다룬다.
create table public.member_push_devices (
  endpoint text primary key,
  user_id uuid not null references auth.users on delete cascade,
  auth text not null,
  p256dh text not null,
  muted text[] not null default '{}',
  enabled_at timestamptz not null default now()
);
alter table public.member_push_devices enable row level security;
revoke all on public.member_push_devices from public,anon,authenticated;
grant select,insert,update,delete on public.member_push_devices to service_role;


-- 같은 기기·사건은 한 번만 선점한다. 구독 해지 시 함께 지운다.
create table private.push_claims (
  endpoint text references public.member_push_devices(endpoint) on delete cascade,
  event_id text,
  claimed_at timestamptz not null default now(),
  primary key(endpoint,event_id)
);
revoke all on private.push_claims from public,anon,authenticated;

create function public.claim_member_push(p_kind text, p_id text default null, p_now timestamptz default now())
returns table(endpoint text,auth text,p256dh text,event_id text,body text,href text)
language sql security definer set search_path='' as $$
  with devices as materialized (
    select d.* from public.member_push_devices d join auth.users u on u.id=d.user_id
    where exists(select 1 from public.memberships m where m.user_id=d.user_id and m.status='active'
      and m.started_at<=p_now and (m.ended_at is null or m.ended_at>p_now))
      or exists(select 1 from public.guide_accounts g where g.user_id=d.user_id and g.status='active')
      or u.raw_app_meta_data->>'role'='admin'
  ), planned as materialized (
    select m.user_id,g.cohort,w.week_number,s.starts_at,s.venue,
      private.group_talk_week_opens_at(g.id,w.week_number) as opens_at,
      public.talk_due_at(null,w.week_number,s.starts_at) as due_at,
      exists(select 1 from public.completed_talk_weeks a where a.cohort=g.cohort and a.week_number=w.week_number and a.user_id=m.user_id) as answered,
      (p_now at time zone 'Asia/Seoul')::date as today
    from public.talk_groups g join public.talk_group_members m on m.group_id=g.id
    join public.profiles p on p.id=m.user_id and p.cohort=g.cohort
    join public.cohorts c on c.name=g.cohort
    join public.talk_meetings s on s.group_id=g.id
    cross join lateral (values (s.week_number::int),(s.week_number+1)) w(week_number)
    where p_kind='scheduled' and extract(hour from p_now at time zone 'Asia/Seoul')=9
      and (c.ends_at is null or c.ends_at>p_now) and (w.week_number%2=0 or s.starts_at>p_now)
  ), events(kind,k,msg,url,recipient,author,created) as (
    select p.category,'post:'||p.id,case when p.category='books' then '새 인생책 소개가 올라왔어요.' else '글 나눔에 새 글이 올라왔어요.' end,
      '/membership/community/'||p.id,null::uuid,p.user_id,p.created_at
      from public.community_posts p where p_kind='post' and p.id::text=p_id
    union all
    select 'notice','notice:'||n.id,'[공지] '||n.title,'/membership?notice='||n.id,null,null,n.created_at
      from public.member_notices n where p_kind='notice' and n.id::text=p_id
    union all
    select 'activity','activity:'||a.id,'새 소모임이 열렸어요. '||a.title,'/membership/activities/'||a.id,null,null,a.first_opened_at
      from public.activities a where p_kind='activity' and a.id::text=p_id and a.kind='gatherings'
      and a.status='open' and a.closes_at>p_now and a.first_opened_at>=p_now-interval '5 minutes'
    union all
    select 'change',x.item,x.label||' · '||x.detail,'/my#my-confirmed-group',x.user_id,null,x.changed_at
      from private.current_meeting_changes x where p_kind='change' and x.group_id::text=p_id
        and x.changed_at>=p_now-interval '5 minutes'
    union all
    select case when week_number%2=0 then 'record' else 'question' end,
      case when week_number%2=0 then 'record:' else 'question:' end||cohort||':'||week_number,
      cohort||' '||((week_number+1)/2)||case when week_number%2=0 then '회차 실천 기록이 열렸어요.' else '회차 사전 질문이 열렸어요.' end,
      '/membership/talk/'||replace(cohort,'기','')||'/'||week_number,user_id,null,(today+time '09:00') at time zone 'Asia/Seoul'
      from planned where (opens_at at time zone 'Asia/Seoul')::date=today and opens_at<=p_now and not answered
        and (week_number%2=0 or (due_at at time zone 'Asia/Seoul')::date>today)
    union all
    select 'deadline','deadline:'||cohort||':'||week_number||':'||extract(epoch from due_at),
      ((week_number+1)/2)||'회차 사전 질문이 오늘 '||to_char(due_at at time zone 'Asia/Seoul','HH24:MI')||'에 마감돼요.',
      '/membership/talk/'||replace(cohort,'기','')||'/'||week_number,user_id,null,(today+time '09:00') at time zone 'Asia/Seoul'
      from planned where week_number%2=1 and not answered and opens_at<=p_now
        and (due_at at time zone 'Asia/Seoul')::date=today and due_at>p_now
    union all
    select 'meeting','meeting:'||cohort||':'||extract(epoch from starts_at),
      '내일 '||to_char(starts_at at time zone 'Asia/Seoul','HH24:MI')||' 독서모임 · '||
        coalesce(nullif(replace(trim(venue),chr(10),' · '),''),'장소 확정 전 · 나의 서재에서 확인해 주세요.'),
      '/my#my-confirmed-group',user_id,null,(today+time '09:00') at time zone 'Asia/Seoul'
      from planned where week_number%2=1 and (starts_at at time zone 'Asia/Seoul')::date=today+1
  ), targets as materialized (
    select d.endpoint,d.auth,d.p256dh,e.k,e.msg,e.url from devices d join events e
      on (e.recipient is null or d.user_id=e.recipient) and d.user_id is distinct from e.author
      and d.enabled_at<=e.created and not (e.kind=any(d.muted))
  ), claimed as (
    insert into private.push_claims(endpoint,event_id)
      select t.endpoint,t.k from targets t on conflict do nothing returning *
  )
  select t.* from targets t join claimed c on c.endpoint=t.endpoint and c.event_id=t.k;
$$;
revoke all on function public.claim_member_push(text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.claim_member_push(text,text,timestamptz) to service_role;

-- 오전 9시 재확인 때 일시적인 전송 실패만 다시 시도한다.
create function public.release_scheduled_push(p_endpoint text,p_event text)
returns void language sql security definer set search_path='' as $$
  delete from private.push_claims where endpoint=p_endpoint and event_id=p_event
    and (event_id like 'question:%' or event_id like 'meeting:%' or event_id like 'deadline:%' or event_id like 'record:%');
$$;
revoke all on function public.release_scheduled_push(text,text) from public,anon,authenticated;
grant execute on function public.release_scheduled_push(text,text) to service_role;
