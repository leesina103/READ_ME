-- 보관함은 운영자만 조회하며 기존 승인·거절 결과를 유지합니다.
create function public.admin_archived_applications() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.jwt()->'app_metadata'->>'role' is distinct from 'admin' then raise exception 'admin_required'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.archived_at desc) from (
    select a.id,a.name,a.email,a.phone,a.cohort,a.birth_year,a.message,a.status,a.admin_note,
      a.created_at,a.reviewed_at,a.archived_at,a.referral_sources,a.referral_other,a.group_id,
      nullif(trim(p.display_name),'') host_name,g.venue,g.duration_minutes,
      (select jsonb_agg(jsonb_build_object('week_number',m.week_number,'starts_at',m.starts_at)
        order by m.week_number) from public.talk_meetings m where m.group_id=g.id) meetings
    from public.membership_applications a
    left join public.talk_groups g on g.id=a.group_id
    left join public.guide_assignments ga on ga.group_id=g.id
    left join public.guide_accounts account on account.user_id=ga.user_id and account.status='active'
    left join public.profiles p on p.id=account.user_id
    where a.archived_at is not null and a.status in ('approved','rejected')
  ) r),'[]'::jsonb);
end;
$$;

create function public.restore_membership_application(p_application_id bigint,p_archived_at timestamptz) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if auth.jwt()->'app_metadata'->>'role' is distinct from 'admin' then raise exception 'admin_required'; end if;
  update public.membership_applications set archived_at=null,updated_at=now()
    where id=p_application_id and archived_at=p_archived_at and status in ('approved','rejected');
  return found;
end;
$$;
revoke all on function public.admin_archived_applications(),public.restore_membership_application(bigint,timestamptz) from public,anon;
grant execute on function public.admin_archived_applications(),public.restore_membership_application(bigint,timestamptz) to authenticated;

grant delete on public.guide_resource_links to authenticated;
create policy "운영자만 가이드 자료 링크 삭제" on public.guide_resource_links
  for delete to authenticated using ((select private.is_talk_admin()));
