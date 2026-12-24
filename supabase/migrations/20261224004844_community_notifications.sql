-- 공감 알림에는 회원 식별자를 쓰지 않는다. 기존 공감에는 알림을 소급하지 않는다.
alter table private.community_empathy
  add column notification_id uuid not null default gen_random_uuid(),
  add column created_at timestamptz;
alter table private.community_empathy alter column created_at set default now();

-- 등록 직후 해당 댓글 한 건만 푸시 대상으로 조회할 수 있도록 새 댓글 번호를 반환한다.
drop function public.save_community_feedback(bigint,text,bigint,text);
create function public.save_community_feedback(p_post bigint, p_action text, p_comment bigint, p_content text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  new_comment bigint;
  member_id uuid := auth.uid();
begin
  if member_id is null or public.has_active_membership() is not true then
    raise insufficient_privilege;
  end if;
  case p_action
    when 'react' then
      insert into private.community_empathy(post_id,user_id) values(p_post,member_id) on conflict do nothing;
    when 'undo' then
      delete from private.community_empathy where post_id=p_post and user_id=member_id;
    when 'add' then
      insert into private.community_comments(post_id,user_id,cohort,content)
      values(p_post,member_id,(select cohort from public.profiles where id=member_id),trim(p_content)) returning id into new_comment;
    when 'edit' then
      update private.community_comments set content=trim(p_content)
      where id=p_comment and post_id=p_post and user_id=member_id;
      if not found then raise insufficient_privilege; end if;
    when 'delete' then
      delete from private.community_comments where id=p_comment and post_id=p_post and user_id=member_id;
      if not found then raise insufficient_privilege; end if;
    else raise invalid_parameter_value;
  end case;
  return new_comment;
end $$;

revoke all on function public.save_community_feedback(bigint,text,bigint,text) from public,anon;
grant execute on function public.save_community_feedback(bigint,text,bigint,text) to authenticated;

create or replace function public.member_notifications(p_read text[] default '{}')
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
    select 'comment:'||c.id,coalesce(a.display_name||'님이','멤버가')||' 내 글에 댓글을 남겼어요',p.title,
      '/membership/community/'||p.id||'#comments',c.created_at
    from public.community_posts p join private.community_comments c on c.post_id=p.id
    left join public.profiles a on a.id=c.user_id
    where p.user_id=me and c.user_id<>me and c.created_at>=since_at
    union all
    select 'empathy:'||e.notification_id,'누군가 내 글에 공감했어요',p.title,
      '/membership/community/'||p.id||'#comments',e.created_at
    from public.community_posts p join private.community_empathy e on e.post_id=p.id
    where p.user_id=me and e.user_id<>me and e.created_at>=since_at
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
create or replace function public.claim_member_push(p_kind text, p_id text default null, p_now timestamptz default now())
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
    select 'comment','comment:'||c.id,'내 글에 새 댓글이 달렸어요.',
      '/membership/community/'||p.id||'?comment='||c.id||'#comments',p.user_id,c.user_id,c.created_at
      from private.community_comments c join public.community_posts p on p.id=c.post_id
      where p_kind='comment' and c.id::text=p_id and c.created_at>=p_now-interval '5 minutes'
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
