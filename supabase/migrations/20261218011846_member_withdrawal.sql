-- 신청은 비밀번호를 다시 확인한 서버에서만 받습니다.
create table private.withdrawals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  id uuid unique not null default gen_random_uuid(),
  requested_at timestamptz not null default now()
);
alter table private.withdrawals enable row level security;
revoke all on private.withdrawals from public,anon,authenticated;
alter table public.community_posts alter column user_id drop not null;

create function public.request_withdrawal(p_user uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare request_id uuid;
begin
  if not exists (select from auth.users where id=p_user and email is not null
    and raw_app_meta_data->>'role' is distinct from 'admin') then raise exception 'member_required'; end if;
  insert into private.withdrawals(user_id) values(p_user)
    on conflict(user_id) do nothing returning id into request_id;
  return request_id;
end;
$$;

create function public.my_withdrawal() returns jsonb
language sql stable security definer set search_path='' as $$
  select to_jsonb(w)-'user_id' from private.withdrawals w where user_id=auth.uid();
$$;
create function public.cancel_withdrawal(p_id uuid) returns boolean
language sql security definer set search_path='' as $$
  delete from private.withdrawals where user_id=auth.uid() and id=p_id returning true;
$$;

-- 전화번호만으로 인터뷰의 주인을 추정하지 않습니다.
create view private.withdrawal_review as
select w.id,w.requested_at,u.email,p.full_name,
  coalesce((select jsonb_agg(jsonb_build_object('title',c.title,'content',c.content,
    'book',c.book_title,'author',c.book_author) order by c.id)
    from public.community_posts c where c.user_id=w.user_id),'[]') posts,
  (select count(*) from public.community_posts c where c.user_id=w.user_id) post_count,
  (select string_agg(c.xmin::text,',' order by c.id) from public.community_posts c where c.user_id=w.user_id) post_versions,
  (select jsonb_agg(jsonb_build_object('name',m.name,'cohort',m.cohort,'suffix',right(m.phone,4),
    'version',m.xmin::text) order by m.id) from public.membership_applications m where lower(m.email)=lower(u.email)) applications,
  case
    when u.raw_app_meta_data->>'role'='admin' then '운영자 계정은 탈퇴 처리할 수 없습니다.'
    when exists(select from private.cohort_transitions t where t.user_id=w.user_id) then '기수 전환 예약을 먼저 취소해 주세요.'
    when exists(select from public.guide_assignments g where g.user_id=w.user_id) then '가이드 담당 모임을 먼저 변경해 주세요.'
    when exists(select from public.guide_invitations g where g.created_by=w.user_id)
      or exists(select from public.activity_registrations a where a.reviewed_by=w.user_id)
      then '운영자 처리 이력이 연결되어 있어 별도 정리가 필요합니다.'
    when exists(select from public.activities a where a.host_id=w.user_id)
      or exists(select from public.activity_registrations a where a.user_id=w.user_id and (a.status<>'cancelled' or a.refund_status in ('pending','check_payment')))
      then '소모임 진행·신청·정산 기록을 먼저 정리해 주세요.'
    when exists(select from public.member_invitations i where lower(i.email)=lower(u.email) and i.claimed_by<>w.user_id)
      then '다른 계정에 연결된 초대가 있어 확인이 필요합니다.'
  end blocked
from private.withdrawals w join auth.users u on u.id=w.user_id left join public.profiles p on p.id=w.user_id;
revoke all on private.withdrawal_review from public,anon,authenticated;

create function public.admin_withdrawals(p_count_only boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.jwt()->'app_metadata'->>'role' is distinct from 'admin' then raise exception 'admin_required'; end if;
  if p_count_only then return to_jsonb((select count(*) from private.withdrawals)); end if;
  return coalesce((select jsonb_agg((to_jsonb(r)-'post_versions')||jsonb_build_object('revision',md5(to_jsonb(r)::text))
    order by requested_at) from private.withdrawal_review r),'[]');
end;
$$;

create function public.finish_withdrawal(p_id uuid,p_revision text,p_confirm text,p_checks text[]) returns boolean
language plpgsql security definer set search_path='' as $$
declare target uuid; r private.withdrawal_review;
begin
  if auth.jwt()->'app_metadata'->>'role' is distinct from 'admin'
    or not exists(select from auth.users where id=auth.uid() and raw_app_meta_data->>'role'='admin')
    then raise exception 'admin_required'; end if;
  if p_confirm is distinct from '탈퇴 처리' or not coalesce(p_checks @> array['external','settled','identity'],false)
    then raise exception 'confirmation_required'; end if;
  select user_id into target from private.withdrawals where id=p_id for update;
  if target is null or target=auth.uid() then raise exception 'request_changed'; end if;
  perform 1 from auth.users where id=target for update;
  lock table public.community_posts,public.membership_applications,public.member_invitations,
    private.cohort_transitions,public.guide_assignments,public.activity_registrations in share row exclusive mode nowait;
  select * into strict r from private.withdrawal_review where id=p_id;
  if r.blocked is not null or p_revision is distinct from md5(to_jsonb(r)::text) then raise exception 'request_changed'; end if;
  if r.post_count>0 and not (p_checks @> array['posts']) then raise exception 'confirmation_required'; end if;
  update public.community_posts set user_id=null,display_name='탈퇴한 회원',external_url=null where user_id=target;
  lock table public.operations_worker_lock in share mode nowait;
  if exists(select from public.operations_worker_lock where expires_at>clock_timestamp()) then raise exception 'worker_busy'; end if;
  delete from public.member_invitations where claimed_by=target or lower(email)=lower(r.email);
  delete from public.membership_applications where lower(email)=lower(r.email);
  delete from public.guide_invitations where claimed_by=target;
  update public.guide_audit set actor_id=null where actor_id=target;
  delete from public.activity_proposals where user_id=target;
  delete from public.activity_registrations where user_id=target and status='cancelled';
  -- 계정·독서 기록·신청을 한 트랜잭션에서 처리해 실패 시 게시글도 원상 복구합니다.
  delete from auth.users where id=target;
  if not found then raise exception 'request_changed'; end if;
  return true;
end;
$$;
revoke all on function public.request_withdrawal(uuid) from public,anon,authenticated;
grant execute on function public.request_withdrawal(uuid) to service_role;
revoke all on function public.my_withdrawal(),public.cancel_withdrawal(uuid),public.admin_withdrawals(boolean),
  public.finish_withdrawal(uuid,text,text,text[]) from public,anon;
grant execute on function public.my_withdrawal(),public.cancel_withdrawal(uuid),public.admin_withdrawals(boolean),
  public.finish_withdrawal(uuid,text,text,text[]) to authenticated;
