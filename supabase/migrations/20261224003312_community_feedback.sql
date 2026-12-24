create table private.community_comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.community_posts on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  cohort text not null references public.cohorts(name) on update cascade,
  content text not null check (char_length(content) between 1 and 1000 and content ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);
create index community_comments_post on private.community_comments(post_id,id);
create index community_comments_author on private.community_comments(user_id);
create table private.community_empathy (
  post_id bigint references public.community_posts on delete cascade,
  user_id uuid references auth.users on delete cascade,
  primary key(post_id,user_id)
);
create index community_empathy_member on private.community_empathy(user_id);
alter table private.community_comments enable row level security;
alter table private.community_empathy enable row level security;
revoke all on private.community_comments, private.community_empathy from public, anon, authenticated;

-- 명단은 공개하지 않고 합계와 본인의 공감 여부만 반환한다.
create function public.community_counts(p_ids bigint[])
returns table(post_id bigint, comments bigint, hearts bigint, reacted boolean)
language sql stable security definer set search_path = '' as $$
  select p.id,
    (select count(*) from private.community_comments c where c.post_id=p.id),
    (select count(*) from private.community_empathy e where e.post_id=p.id),
    exists(select from private.community_empathy e where e.post_id=p.id and e.user_id=auth.uid())
  from public.community_posts p
  where auth.uid() is not null and public.has_active_membership() and p.id=any(p_ids[1:20])
$$;

create function public.community_comments(p_post bigint, p_page integer)
returns table(id bigint, content text, display_name text, cohort text, created_at timestamptz, mine boolean)
language sql stable security definer set search_path = '' as $$
  select c.id,c.content,p.display_name,c.cohort,c.created_at,c.user_id=auth.uid()
  from private.community_comments c left join public.profiles p on p.id=c.user_id
  where auth.uid() is not null and public.has_active_membership() and c.post_id=p_post
  order by c.id desc limit 20 offset (greatest(p_page,1)::bigint-1)*20
$$;

create function public.save_community_feedback(p_post bigint, p_action text, p_comment bigint, p_content text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
begin
  if member_id is null or public.has_active_membership() is not true then
    raise insufficient_privilege;
  end if;
  case p_action
    when 'react' then
      insert into private.community_empathy values(p_post,member_id) on conflict do nothing;
    when 'undo' then
      delete from private.community_empathy where post_id=p_post and user_id=member_id;
    when 'add' then
      insert into private.community_comments(post_id,user_id,cohort,content)
      values(p_post,member_id,(select cohort from public.profiles where id=member_id),trim(p_content));
    when 'edit' then
      update private.community_comments set content=trim(p_content)
      where id=p_comment and post_id=p_post and user_id=member_id;
      if not found then raise insufficient_privilege; end if;
    when 'delete' then
      delete from private.community_comments where id=p_comment and post_id=p_post and user_id=member_id;
      if not found then raise insufficient_privilege; end if;
    else raise invalid_parameter_value;
  end case;
end $$;

revoke all on function public.community_counts(bigint[]), public.community_comments(bigint,integer),
  public.save_community_feedback(bigint,text,bigint,text) from public, anon;
grant execute on function public.community_counts(bigint[]), public.community_comments(bigint,integer),
  public.save_community_feedback(bigint,text,bigint,text) to authenticated;
