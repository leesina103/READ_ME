// 운영 데이터와 분리된 PostgreSQL에서 예약 관리의 권한과 상태 전이를 검증합니다.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
let checks = 0;
async function one(sql) { return (await db.query(sql)).rows[0]; }
function equal(actual, expected) { assert.equal(actual, expected); checks++; }
async function fails(sql, pattern) { await assert.rejects(() => db.query(sql), pattern); checks++; }
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;`);
  for (const file of ["20260829010000_create_interview_bookings.sql", "20260928013213_interview_booking_management.sql", "20260928015251_admin_interview_management_link.sql", "20261129123442_admin_manage_interview_slots.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.exec("create schema private; create table public.membership_applications(id bigint generated always as identity,phone text)");
  for (const file of ["20260914000100_admin_interview_list.sql", "20261217052129_allow_interview_rebooking.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.exec("insert into public.interview_slots(id,starts_at,is_open) values (1,now()+interval '1 day',true),(2,now()+interval '2 days',true),(3,now()+interval '3 days',true),(4,now()+interval '4 days',false),(5,now()-interval '1 day',true),(6,now()+interval '60 days',true),(7,now()+interval '61 days',true);");
  await db.exec("set role anon");
  const a = await one("select * from public.book_interview_with_management(1,'검증 하나','01000000001')");
  const b = await one("select * from public.book_interview_with_management(2,'검증 둘','01000000002')");
  const rebook = "select * from public.book_interview_with_management(6,'검증 둘','010-0000-0002')";
  const mark = `select public.admin_set_interview_no_show('${b.application_id}',true)`;
  await fails(rebook, /already_applied/);
  await fails(mark, /permission denied/);
  equal(typeof a.management_token, "string");
  assert.notEqual(a.management_token, b.management_token); checks++;
  await fails(`select public.admin_interview_management_token('${a.application_id}')`, /permission denied/);
  await db.exec("reset role; set role authenticated; select set_config('request.jwt.claims','{}',false)");
  await fails(`select public.admin_interview_management_token('${a.application_id}')`, /admin_required/);
  await db.exec(`select set_config('request.jwt.claims','{"user_metadata":{"role":"admin"}}',false)`);
  await fails(mark, /admin_required/);
  equal((await db.query("update public.interview_slots set is_open=true where id=4 returning id")).rows.length, 0);
  await fails(`select public.admin_interview_management_token('${a.application_id}')`, /admin_required/);
  await db.exec(`select set_config('request.jwt.claims','{"app_metadata":{"role":"admin"}}',false)`);
  await fails(mark, /not_past_booking/);
  equal((await one("update public.interview_slots set is_open=true where id=4 returning is_open")).is_open, true);
  equal((await one("update public.interview_slots set is_open=false where id=4 returning is_open")).is_open, false);
  equal((await db.query("update public.interview_slots set is_open=false where id=5 returning id")).rows.length, 0);
  equal((await one(`select public.admin_interview_management_token('${a.application_id}') as token`)).token, a.management_token);
  await fails("select public.admin_interview_management_token('00000000-0000-4000-8000-000000000000')", /booking_not_found/);
  await db.exec("reset role; set role anon; select set_config('request.jwt.claims','{}',false)");
  equal((await one(`select * from public.get_interview_booking('${a.management_token}')`)).name, "검증 하나");
  equal((await db.query("select * from public.get_interview_booking('00000000-0000-4000-8000-000000000000')")).rows.length, 0);
  await fails("select * from public.interview_applications", /permission denied/);
  await fails("select * from public.manage_interview_booking('00000000-0000-4000-8000-000000000000','cancel')", /booking_not_found/);
  await fails(`select * from public.manage_interview_booking('${a.management_token}','reschedule',2)`, /slot_unavailable/);
  equal((await one(`select * from public.get_interview_booking('${a.management_token}')`)).starts_at.getTime(), a.starts_at.getTime());
  await fails(`select * from public.manage_interview_booking('${a.management_token}','reschedule',4)`, /slot_unavailable/);
  await fails(`select * from public.manage_interview_booking('${a.management_token}','reschedule',5)`, /slot_unavailable/);
  await fails(`select * from public.manage_interview_booking('${a.management_token}','reschedule',1)`, /same_slot/);
  await fails(`select * from public.manage_interview_booking('${a.management_token}','invalid')`, /invalid_booking_action/);
  await fails(`select * from public.manage_interview_booking('${a.management_token}',null)`, /invalid_booking_action/);
  await db.query(`select * from public.manage_interview_booking('${a.management_token}','reschedule',3)`);
  equal((await one(`select * from public.get_interview_booking('${a.management_token}')`)).status, "booked");
  const c = await one("select * from public.book_interview_with_management(1,'검증 셋','01000000003')");
  equal(typeof c.application_id, "string");
  await fails("select * from public.book_interview_with_management(3,'검증 넷','01000000004')", /slot_unavailable/);
  await db.query(`select * from public.manage_interview_booking('${a.management_token}','cancel')`);
  equal((await one(`select * from public.get_interview_booking('${a.management_token}')`)).can_manage, false);
  await fails(`select * from public.manage_interview_booking('${a.management_token}','reschedule',3)`, /booking_cancelled/);
  const d = await one("select * from public.book_interview_with_management(3,'검증 하나','01000000001')");
  assert.notEqual(d.management_token, a.management_token); checks++;
  await db.exec("reset role; update public.interview_slots set starts_at=now()-interval '1 hour' where id=2; set role anon;");
  await fails(`select * from public.manage_interview_booking('${b.management_token}','cancel')`, /booking_started/);
  await fails(`select * from public.manage_interview_booking('${b.management_token}','reschedule',1)`, /booking_started/);
  equal((await one(`select * from public.get_interview_booking('${b.management_token}')`)).can_manage, false);
  const admin = "reset role;set role authenticated;select set_config('request.jwt.claims','{\"app_metadata\":{\"role\":\"admin\"}}',false)";
  await db.exec(admin);
  await fails(`select public.admin_set_interview_no_show('${a.application_id}',true)`, /not_past_booking/);
  await db.exec(mark);
  equal((await one(`select no_show from public.admin_list_interview_applications() where id='${b.application_id}'`)).no_show, true);
  await db.exec("reset role");
  const membership = "insert into public.membership_applications(phone) values('01000000002')";
  await fails(membership, /interview_no_show_restricted/);
  await db.exec("set role anon");
  await fails(rebook, /interview_no_show_restricted/);
  await db.exec(admin);
  await db.exec(`select public.admin_set_interview_no_show('${b.application_id}',false)`);
  await db.exec("reset role;" + membership);
  await db.exec(admin);
  await db.exec(mark);
  await db.exec("reset role;update public.interview_slots set starts_at=now()-interval '3 months 1 day' where id=2;" + membership + ";set role anon");
  const repeat = await one(rebook);
  assert.notEqual(repeat.management_token, b.management_token);
  equal((await one(`select * from public.get_interview_booking('${b.management_token}')`)).status, "booked");
  await fails("select * from public.book_interview_with_management(7,'검증 둘','01000000002')", /already_applied/);
  await db.exec("reset role;update public.interview_slots set starts_at=now()-interval '1 day 1 hour' where id=6;set role anon");
  equal(typeof (await one("select * from public.book_interview_with_management(7,'검증 둘','01000000002')")).application_id, "string");
  await db.exec(`reset role; create role service_role;
    create function public.submit_membership_application(text,text,text,integer,uuid,text,text) returns boolean language sql as 'select true';
    create function public.submit_membership_application_with_referral(text,text,text,integer,uuid,text,text,text[],text) returns boolean language sql as 'select true';`);
  await db.exec(await readFile(new URL("../supabase/migrations/20261217065018_limit_public_applications.sql", import.meta.url), "utf8"));
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await fails(rebook, /permission denied/);
    await fails("select public.submit_interview_application(1,'테스트','01000000000')", /permission denied/);
    await fails(`select public.manage_interview_booking('${repeat.management_token}','cancel')`, /permission denied/);
    await fails("select public.submit_membership_application(null,null,null,null,null,null,null)", /permission denied/);
    await fails("select public.submit_membership_application_with_referral(null,null,null,null,null,null,null,null,null)", /permission denied/);
    await fails("select public.take_application_quota('interview','bad')", /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("insert into public.interview_slots(id,starts_at,is_open) values (8,now()+interval '90 days',true); set role service_role");
  const quota = async (scope, char = "a") => (await one(`select public.take_application_quota('${scope}',repeat('${char}',64)) ok`)).ok;
  for (const [scope, limit] of [["interview",3],["membership",5],["alimtalk",5]]) {
    for (let i=0; i<limit; i++) equal(await quota(scope), true);
    equal(await quota(scope), false);
    equal(await quota(scope,"b"), true);
  }
  const fresh = await one("select * from public.book_interview_with_management(8,'검증 신규','01000000009')");
  await db.exec(`select public.manage_interview_booking('${fresh.management_token}','cancel')`);
  await db.exec(`reset role; update private.application_limits set used_at=case when scope='alimtalk'
    then date_trunc('day',now(),'Asia/Seoul')-interval '1 second' else now()-interval '10 minutes 1 second' end;
    set role service_role`);
  for (const scope of ["interview","membership","alimtalk"]) equal(await quota(scope), true);
  console.log(`인터뷰 예약 관리 검증 ${checks}개 통과`);
} finally { await db.close(); }
