-- 서버가 확인한 로그인 회원의 접수 내역 또는 사용 전 일회용 링크의 금액만 조회합니다.
create function private.application_receipt(p_cohort text, p_user uuid, p_payment uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when p_user is null then jsonb_build_object('fee',r.fee)
    else jsonb_build_object('name',a.name,'fee',r.fee,
      'group',jsonb_build_object('host_name',coalesce(nullif(trim(p.display_name),''),''),
        'duration_minutes',g.duration_minutes,'meetings',coalesce((
          select jsonb_agg(jsonb_build_object('week_number',m.week_number,'starts_at',m.starts_at)
            order by m.week_number) from public.talk_meetings m where m.group_id=g.id
        ),'[]'::jsonb))) end
  from private.reapply_payments r
  left join public.membership_applications a on a.id=r.application_id and a.cohort=r.cohort
  left join public.talk_groups g on g.id=a.group_id and g.cohort=r.cohort
  left join public.guide_assignments ga on ga.group_id=g.id
  left join public.guide_accounts gu on gu.user_id=ga.user_id and gu.status='active'
  left join public.profiles p on p.id=gu.user_id
  where r.cohort=p_cohort and r.confirmed_at is not null and (
    (p_user is null and r.user_id is null and r.application_token=p_payment and r.application_id is null)
    or (p_payment is null and r.user_id=p_user and a.status='pending' and a.archived_at is null)
  )
$$;
revoke all on function private.application_receipt(text,uuid,uuid) from public,anon,authenticated;
grant execute on function private.application_receipt(text,uuid,uuid) to service_role;

create function public.application_receipt(p_cohort text, p_user uuid, p_payment uuid)
returns jsonb language sql stable security invoker set search_path=''
return private.application_receipt(p_cohort,p_user,p_payment);
revoke all on function public.application_receipt(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.application_receipt(text,uuid,uuid) to service_role;
