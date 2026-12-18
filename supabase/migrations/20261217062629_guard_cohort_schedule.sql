-- 기존 이름으로 추가할 때 일정을 덮어쓰던 호출 경로를 제거합니다.
drop function public.admin_save_cohort(text, timestamptz, timestamptz, boolean);

create function public.admin_save_cohort(
  p_name text, p_starts_at timestamptz, p_ends_at timestamptz,
  p_application_open boolean, p_original jsonb, p_confirmed boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare
  target text := regexp_replace(coalesce(p_name, ''), '\s+', '', 'g');
  previous public.cohorts%rowtype;
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if (auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
    raise exception 'admin_required';
  end if;
  if target !~ '^[0-9]+기$' then raise exception 'invalid_cohort_name'; end if;
  if p_starts_at is null or p_ends_at < p_starts_at or p_application_open is null then
    raise exception 'invalid_cohort_schedule';
  end if;

  -- 수정은 화면을 열었을 때와 같은 일정에만 허용합니다.
  if p_original is not null then
    select * into previous from public.cohorts where name = target for update;
    if not found or target is distinct from (p_original->>'name')
      or previous.starts_at is distinct from (p_original->>'starts_at')::timestamptz
      or previous.ends_at is distinct from (p_original->>'ends_at')::timestamptz
      or previous.application_open is distinct from (p_original->>'application_open')::boolean then
      raise exception 'cohort_changed';
    end if;
  end if;

  if p_confirmed is not true and (
    (previous.starts_at <= now() and previous.starts_at is distinct from p_starts_at)
    or (previous.ends_at is distinct from p_ends_at and (p_ends_at at time zone 'Asia/Seoul')::date <= today)
    or p_application_open <> coalesce(previous.application_open, false)
  ) then raise exception 'confirmation_required'; end if;

  if p_original is null then
    insert into public.cohorts(name, starts_at, ends_at, application_open)
      values(target, p_starts_at, p_ends_at, p_application_open)
      on conflict (name) do nothing;
    if not found then raise exception 'cohort_exists'; end if;
  else
    update public.cohorts set starts_at = p_starts_at, ends_at = p_ends_at,
      application_open = p_application_open where name = target;
  end if;
end;
$$;
revoke all on function public.admin_save_cohort(text,timestamptz,timestamptz,boolean,jsonb,boolean) from public, anon;
grant execute on function public.admin_save_cohort(text,timestamptz,timestamptz,boolean,jsonb,boolean) to authenticated;
