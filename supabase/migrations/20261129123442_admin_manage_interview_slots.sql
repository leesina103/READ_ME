-- 운영자는 앞으로 시작할 시간대의 신규 예약 접수 여부만 변경합니다.
grant select (id, starts_at, is_open), update (is_open) on public.interview_slots to authenticated;

create policy admin_read_interview_slots on public.interview_slots
for select to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy admin_update_interview_slots on public.interview_slots
for update to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin' and starts_at > now())
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin' and starts_at > now());
