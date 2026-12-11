create table public.guide_resource_links (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  url text not null check (
    octet_length(url) <= 2048 and url ~ '^https://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$'
  ),
  cohort text references public.cohorts(name) on update cascade,
  round smallint,
  created_at timestamptz not null default now(),
  constraint guide_resource_scope check (
    (cohort is null and round is null)
    or (cohort is not null and round is not null and round between 1 and 4)
  ),
  constraint guide_resource_unique_link unique nulls not distinct (cohort, round, url)
);

alter table public.guide_resource_links enable row level security;
revoke all on public.guide_resource_links from public, anon, authenticated;
grant select, insert on public.guide_resource_links to authenticated;

create policy "운영자와 대상 가이드의 자료 조회"
  on public.guide_resource_links for select to authenticated
  using (
    (select private.is_talk_admin())
    or (cohort is null and (select public.my_guide_status()) = 'active')
    or (cohort is not null and public.can_staff_read_cohort(cohort))
  );

create policy "운영자의 자료 등록"
  on public.guide_resource_links for insert to authenticated
  with check ((select private.is_talk_admin()));
