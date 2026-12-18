// 실서비스 계정을 만들지 않고 PostgreSQL에서 가입과 담당 모임 권한을 검증합니다.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
const uid = n => `00000000-0000-0000-0000-${String(n).padStart(12,"0")}`;
const gid = n => `10000000-0000-0000-0000-${String(n).padStart(12,"0")}`;
let checks = 0;
async function equal(sql, value) { assert.deepEqual(Object.values((await db.query(sql)).rows[0])[0],value); checks++; }
async function fail(sql, regex) { await assert.rejects(()=>db.query(sql),regex); checks++; }
async function login(n) { await db.exec(`reset role; set role ${n ? "authenticated" : "anon"}; select set_config('request.user','${n ? uid(n) : ""}',false)`); }
try {
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema private;
    grant usage on schema auth to anon,authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.user',true),'')::uuid$$;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}');
    create function private.is_talk_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from auth.users where id=auth.uid() and raw_app_meta_data->>'role'='admin')$$;
    create table public.cohorts(name text primary key,starts_at timestamptz,ends_at timestamptz);
    create table public.profiles(id uuid primary key references auth.users,full_name text,display_name text,cohort text,onboarding_completed_at timestamptz);
    alter table public.profiles enable row level security; grant select on public.profiles to authenticated;
    create policy own_row on public.profiles to authenticated using(id=auth.uid());
    create table public.talk_groups(id uuid primary key,cohort text references public.cohorts,name text,host_name text,host_style text,venue text,duration_minutes integer,application_open boolean default true);
    create table public.talk_meetings(group_id uuid references public.talk_groups,week_number smallint,starts_at timestamptz,primary key(group_id,week_number));
    create table public.talk_group_members(user_id uuid references auth.users,cohort text,group_id uuid references public.talk_groups);
    create table public.member_invitations(id bigint generated always as identity primary key,name text,email text,cohort text,group_id uuid,claimed_by uuid,claimed_at timestamptz);
    create table public.session_answers(user_id uuid,cohort text,week_number smallint,content text,created_at timestamptz default now());
    insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values('${uid(1)}','admin@test.local',now(),'{"role":"admin"}'),('${uid(2)}','member@test.local',now(),'{}');
    insert into public.profiles values('${uid(1)}','운영자','운영자',null,now()),('${uid(2)}','회원','회원별명','1기',now());
    insert into public.cohorts values('1기',now()-interval '1 day',now()+interval '100 days');
    insert into public.talk_groups values('${gid(1)}','1기','모임 A','가이드','소개','강남',180,true),('${gid(2)}','1기','모임 B','가이드','소개','강북',180,true);
    insert into public.talk_meetings select g.id,w,now()+w*interval '8 days' from public.talk_groups g cross join unnest(array[1,3,5,7]) w;
    insert into public.talk_group_members values('${uid(2)}','1기','${gid(1)}');
    insert into public.session_answers(user_id,cohort,week_number,content) values('${uid(2)}','1기',1,'공개 답변'),('${uid(2)}','1기',8,'미래 답변');
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261022082058_guide_roles.sql",import.meta.url),"utf8"));
  await db.exec(`
    alter table public.profiles add bio text default '',add cohort_message text default '',add introduction_word text default '';
    create table public.memberships(user_id uuid,status text,ended_at timestamptz);
    create table public.member_cohorts(user_id uuid,cohort text);
    insert into public.memberships values('${uid(2)}','active',null);
    insert into public.member_cohorts values('${uid(2)}','1기');
    insert into public.cohorts values('2기',now()-interval '1 day',null);
    alter table public.session_answers enable row level security;
    alter table public.cohorts enable row level security;
    grant select on public.cohorts to authenticated;
    grant select on public.session_answers to authenticated;
    create function public.talk_due_at(timestamptz,integer,timestamptz) returns timestamptz language sql as $$select $3$$;
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261022083947_role_hierarchy_member_access.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261211054614_guide_resource_links.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261218020143_admin_archives_and_resource_removal.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261215002802_guide_checklists.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261215003425_assigned_guide_checklists.sql",import.meta.url),"utf8"));
  await login(1);
  await db.exec(`
    insert into public.guide_resource_links(title,url,cohort,round) values
      ('공통 자료','https://example.com/guide',null,null),
      ('1기 발제문','https://example.com/round-one','1기',1),
      ('2기 발제문','https://example.com/round-two','2기',1)
  `);
  await db.exec("insert into public.guide_resource_links(title,url) values ('삭제 예시','https://example.com/remove'); delete from public.guide_resource_links where url='https://example.com/remove'");
  await equal("select count(*)::int from public.guide_resource_links",3);
  await fail("insert into public.guide_resource_links(title,url) values ('중복','https://example.com/guide')",/guide_resource_unique_link/);
  await fail("insert into public.guide_resource_links(title,url) values ('잘못된 링크','javascript:alert(1)')",/check constraint/);
  await fail("insert into public.guide_resource_links(title,url,cohort) values ('회차 누락','https://example.com/missing','1기')",/guide_resource_scope/);
  await login(2);
  await equal("select count(*)::int from public.guide_resource_links",0);
  await fail("insert into public.guide_resource_links(title,url) values ('회원 등록','https://example.com/member')",/row-level security/);
  await login(null);
  await fail("select * from public.guide_resource_links",/permission denied/);
  await fail("select public.guide_checklists()",/permission denied/);
  await db.exec("reset role");
  await db.exec(await readFile(new URL("../supabase/migrations/20261125011822_group_question_release_dates.sql",import.meta.url),"utf8"));
  // 첫 공개가 기수 시작 전이고 연말 휴무로 회차 간격이 달라도 실제 직전 모임을 따릅니다.
  await db.exec(`begin;
    update public.cohorts set starts_at='2026-12-14T00:00:00+09' where name='1기';
    update public.talk_meetings set starts_at=(
      case week_number when 1 then '2026-12-19' when 3 then '2027-01-09'
        when 5 then '2027-01-23' when 7 then '2027-02-06' end || 'T15:00:00+09'
    )::timestamptz where group_id='${gid(1)}'`);
  await login(2);
  await equal("select array_agg(to_char(opens_at at time zone 'Asia/Seoul','MM-DD HH24:MI') order by week_number) from public.my_talk_schedule('1기')",
    ["12-05 00:00","12-20 00:00","12-20 00:00","01-10 00:00","01-10 00:00","01-24 00:00","01-24 00:00","02-07 00:00"]);
  await db.exec(`reset role;
    update public.talk_groups set name=case when id='${gid(1)}' then '토요일 오후 1' else '금요일 오후 1' end;
    update public.talk_meetings set starts_at='2026-12-18T19:30:00+09' where group_id='${gid(2)}' and week_number=1;`);
  for (const file of [
    "20261204041741_first_cohort_december_question_release",
    "20261216074158_first_cohort_week_two_output_release",
    "20261216090040_sync_output_and_next_question_release",
    "20261217041555_first_cohort_split_week_two_release"
  ]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}.sql`, import.meta.url), "utf8"));
  }
  await equal(`select array_agg(to_char(private.group_talk_week_opens_at('${gid(2)}',w) at time zone 'Asia/Seoul','MM-DD HH24:MI') order by w) from generate_series(1,3) w`,
    ["12-07 00:00","12-20 00:00","12-23 00:00"]);
  await login(2);
  await equal("select array_agg(to_char(opens_at at time zone 'Asia/Seoul','MM-DD HH24:MI') order by week_number) from public.my_talk_schedule('1기')",
    ["12-07 00:00","12-20 00:00","12-23 00:00","01-10 00:00","01-10 00:00","01-24 00:00","01-24 00:00","02-07 00:00"]);
  await db.exec("rollback");
  await db.exec(await readFile(new URL("../supabase/migrations/20261022090131_guide_group_first_meeting.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261023010142_guide_invitation_history.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261023011348_guide_audit_cleanup.sql",import.meta.url),"utf8"));
  await db.exec(`create trigger signup after insert on auth.users for each row execute function public.handle_new_user()`);
  await db.exec(`insert into public.member_invitations(name,email,cohort) values('일반 회원','normal@test.local','1기'); insert into auth.users(id,email,raw_user_meta_data) values('${uid(7)}','normal@test.local','{"display_name":"일반 회원"}')`);
  await equal(`select cohort from public.profiles where id='${uid(7)}'`,"1기");
  await equal(`select claimed_by from public.member_invitations where email='normal@test.local'`,uid(7));
  await login(2);
  await fail("select public.admin_guide_overview()",/admin_required/);
  await fail("select public.admin_manage_guide('approve')",/admin_required/);
  await fail("select * from public.guide_accounts",/permission denied/);
  await equal("select count(*)::int from public.profiles",1);
  await login(1);
  let cancelledId;
  for (const c of ["a","b","c"]) cancelledId = (await db.query(`select public.admin_manage_guide('invite',p_token=>'${c.repeat(64)}') id`)).rows[0].id;
  await db.query("select public.admin_manage_guide('cancel_invite',p_invitation=>$1)",[cancelledId]);
  const invitations = (await db.query("select public.admin_guide_overview()->'invitations' rows")).rows[0].rows;
  assert.equal(invitations.length,2); checks++;
  for (const invitation of invitations) {
    const token = (await db.query("select public.admin_guide_invitation_link($1) token",[invitation.id])).rows[0].token;
    assert.ok(["a".repeat(64),"b".repeat(64)].includes(token)); checks++;
  }
  await fail(`select public.admin_guide_invitation_link('${cancelledId}')`,/invitation_unavailable/);
  await login(2);
  await fail(`select public.admin_guide_invitation_link('${invitations[0].id}')`,/admin_required/);
  await fail("select token_value from public.guide_invitations",/permission denied/);

  await login(null);
  await equal(`select public.guide_invitation_valid('${"a".repeat(64)}')`,true);
  await fail("select public.admin_guide_overview()",/permission denied/);
  await db.exec("reset role");
  await fail(`insert into auth.users(id,email,raw_user_meta_data) values('${uid(9)}','bad@test.local','{"display_name":"잘못된 가입","role":"admin"}')`,/signup_not_allowed/);
  await fail(`insert into auth.users(id,email,raw_user_meta_data) values('${uid(9)}','bad@test.local','{"display_name":"잘못된 가입","guide_token":"${"c".repeat(64)}"}')`,/guide_invitation_unavailable/);
  await db.exec(`update public.guide_invitations set expires_at=now()-interval '1 day' where token_hash=encode(sha256(convert_to('${"b".repeat(64)}','UTF8')),'hex')`);
  await fail(`insert into auth.users(id,email,raw_user_meta_data) values('${uid(9)}','bad@test.local','{"display_name":"만료된 가입","guide_token":"${"b".repeat(64)}"}')`,/guide_invitation_unavailable/);
  await db.exec(`insert into auth.users(id,email,raw_user_meta_data) values('${uid(3)}','guide@test.local','{"display_name":"신규 가이드","guide_token":"${"a".repeat(64)}","role":"admin"}')`);
  await equal(`select cohort from public.profiles where id='${uid(3)}'`,null);
  await equal(`select raw_app_meta_data->>'role' from auth.users where id='${uid(3)}'`,null);
  await fail(`insert into auth.users(id,email,raw_user_meta_data) values('${uid(4)}','reuse@test.local','{"display_name":"재사용 가입","guide_token":"${"a".repeat(64)}"}')`,/guide_invitation_unavailable/);
  await login(3);
  await equal("select public.my_guide_status()","pending");
  await equal("select count(*)::int from public.guide_resource_links",0);
  await equal("select public.has_active_membership()",false);
  await equal("select public.membership_staff_context()->>'role'","member");
  await equal("select public.guide_groups()",[]);
  await fail(`select public.guide_group_detail('${gid(1)}')`,/guide_required/);
  await fail(`select public.guide_group_answers('${gid(1)}')`,/guide_required/);
  await login(1);
  await fail(`select public.admin_manage_guide('approve','${uid(3)}',array['${gid(1)}']::uuid[])`,/onboarding_required/);
  await db.exec(`reset role; update auth.users set email_confirmed_at=now() where id='${uid(3)}'; update public.profiles set onboarding_completed_at=now() where id='${uid(3)}'`);
  await login(1);
  await db.exec(`select public.admin_manage_guide('approve','${uid(3)}',array['${gid(1)}']::uuid[])`);
  await fail(`select public.admin_manage_guide('approve','${uid(2)}',array['${gid(1)}']::uuid[])`,/group_already_assigned/);
  await login(3);
  await equal("select public.has_active_membership()",true);
  await equal("select public.membership_staff_context()->>'role'","guide");
  await equal("select public.membership_staff_context()->'cohorts'",["1기"]);
  await db.exec("delete from public.guide_resource_links where url='https://example.com/guide'");
  await equal("select array_agg(url order by url) from public.guide_resource_links",["https://example.com/guide","https://example.com/round-one"]);
  await fail("insert into public.guide_resource_links(title,url) values ('가이드 등록','https://example.com/guide-create')",/row-level security/);
  await equal("select count(*)::int from public.cohorts",1);
  await equal("select public.is_cohort_member('2기')",false);
  await equal("select count(*)::int from public.staff_member_directory('1기')",1);
  await fail("select * from public.staff_member_directory('2기')",/cohort_access_required/);
  await equal("select count(*)::int from public.session_answers",1);
  await fail("select * from public.my_talk_schedule('2기')",/membership_required/);
  await equal("select count(*)::int from public.my_talk_schedule('1기')",8);
  await equal("select jsonb_array_length(public.guide_groups())",1);
  const check = `select public.set_guide_check('${gid(1)}',1,'water',true)`;
  const waterSaved = "select public.guide_checklists()->0->'meetings'->0->'checks' ? 'water'";
  await equal("select jsonb_array_length(public.guide_checklists())",1);
  await fail(`select public.set_guide_check('${gid(2)}',1,'water',true)`,/guide_required/);
  await fail(`select public.set_guide_check('${gid(1)}',7,'next',true)`,/invalid_check/);
  await db.query(check);
  await db.exec("reset role");
  await db.exec(await readFile(new URL("../supabase/migrations/20261216023329_guide_preparation_items.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261216044948_guide_tray_checks.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261218020531_guide_charger_check.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261218060116_guide_check_items.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261218060558_remove_guide_music_selection.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261218065117_merge_guide_preparation_items.sql",import.meta.url),"utf8"));
  await login(0);
  await fail("select public.guide_check_items()",/permission denied/);
  await login(3);
  await fail("select public.edit_guide_check_item(null,0,'테스트',false)",/admin_required/);
  await fail(`select public.set_guide_check('${gid(1)}',1,'arrival',true)`,/invalid_check/);
  await fail(`select public.set_guide_check('${gid(1)}',7,'next',true)`,/invalid_check/);
  await equal(waterSaved,true);
  await equal("select public.guide_checklists()->0->'meetings'->1->'checks'",{});
  await login(1);
  await equal("select jsonb_array_length(public.guide_groups())",2);
  await equal("select jsonb_array_length(public.guide_checklists())",1);
  await fail("select public.edit_guide_check_item(null,0,'물, 간식(사탕, 초콜릿) 챙기기',false)",/duplicate key/);
  await fail("select public.edit_guide_check_item(null,0,'  ',false)",/check constraint/);
  await fail("select public.edit_guide_check_item(null,6,'테스트',false)",/check constraint/);
  await equal(waterSaved,true);
  await fail(check,/guide_required/);
  await login(2);
  await equal("select public.guide_checklists()",[]);
  await equal("select public.guide_check_items()",[]);
  await fail(check,/guide_required/);
  await login(3);
  await db.query(`select public.set_guide_check('${gid(1)}',1,'water',false)`);
  await equal(waterSaved,false);
  if (process.argv[3]) {
    const { testChecklist } = await import("./test-guide-checklist.mjs");
    await db.exec(`reset role;
      create temp table original_schedule as select * from public.talk_meetings;
      insert into public.guide_resource_links(title,url) values
        ('배경음악 · Late-Night Piano Trio at a Manhattan Hotel Bar (3시간)','https://example.com/music');
      update public.talk_meetings set starts_at=((now() at time zone 'Asia/Seoul')::date + time '14:00') at time zone 'Asia/Seoul'
      where group_id='${gid(1)}' and week_number=1;
      set role authenticated;`);
    await testChecklist(db, uid, process.argv[3]);
    await db.exec(`reset role; update public.talk_meetings m set starts_at=s.starts_at
      from original_schedule s where m.group_id=s.group_id and m.week_number=s.week_number;`);
    await login(3);
  }
  await equal(`select public.guide_group_detail('${gid(1)}')->'members'`,[{name:"회원",nickname:"회원별명"}]);
  await equal(`select jsonb_array_length(public.guide_group_answers('${gid(1)}'))`,1);
  await fail(`select public.guide_group_detail('${gid(2)}')`,/guide_required/);
  await fail(`select public.guide_group_answers('${gid(2)}')`,/guide_required/);
  await db.exec("reset role");
  await db.exec(await readFile(new URL("../supabase/migrations/20261203081508_meeting_venue.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261203115752_admin_meeting_venue.sql",import.meta.url),"utf8"));
  await login(3);
  const group = (await db.query(`select public.guide_group_detail('${gid(1)}') d`)).rows[0].d;
  const before = Object.fromEntries(["host_name","host_style","venue","duration_minutes","meetings"].map(k=>[k,group[k]]));
  const forged = {...before,venue:"새 장소",meetings:before.meetings.map((m,i)=>i===1?{...m,venue:"2회차 별도 주소"}:m),application_open:false,name:"위조 이름"};
  await assert.rejects(()=>db.query("select public.guide_save_group($1,$2,$3)",[gid(1),forged,before]),/venue_admin_required/);
  await assert.rejects(()=>db.query("select public.admin_set_meeting_venue($1,'1기',3,'공간','주소','')",[gid(1)]),/admin_required/);
  const changed = {...before,duration_minutes:150};
  const invalid = {...before,meetings: before.meetings.map((m,i)=>i===0 ? {...m,starts_at:"2000-01-01T00:00:00Z"} : m)};
  await assert.rejects(()=>db.query("select public.guide_save_group($1,$2,$3)",[gid(1),invalid,before]),/invalid_schedule/); checks++;
  await db.query("select public.guide_save_group($1,$2,$3)",[gid(1),changed,before]); checks++;
  await login(1);
  await db.query("select public.admin_set_meeting_venue($1,'1기',3,'공간','서울 주소','')",[gid(1)]);
  await login(3);
  await equal(`select public.guide_group_detail('${gid(1)}')->'meetings'->1->>'venue'`,"공간\n서울 주소");
  const saved = (await db.query("select public.guide_group_detail($1) detail",[gid(1)])).rows[0].detail;
  const refreshed = Object.fromEntries(Object.keys(before).map(k=>[k,saved[k]]));
  await assert.rejects(()=>db.query("select public.guide_save_group($1,$2,$3)",[gid(1),{...refreshed,meetings:refreshed.meetings.map(m=>({...m,venue:"변경 시도"}))},refreshed]),/venue_admin_required/);
  await db.query("select public.guide_save_group($1,$2,$3)",[gid(1),{...refreshed,duration_minutes:160},refreshed]);
  await equal(`select public.guide_group_detail('${gid(1)}')->'meetings'->1->>'venue'`,"공간\n서울 주소");
  await equal(`select public.guide_group_detail('${gid(1)}')->'meetings'->0->>'venue'`,null);
  await equal(`select public.guide_group_detail('${gid(1)}')->>'venue'`,"강남");
  await equal(`select public.guide_group_detail('${gid(1)}')->>'name'`,"모임 A");
  await db.exec("reset role"); await equal(`select application_open from public.talk_groups where id='${gid(1)}'`,true); await login(3);
  await assert.rejects(()=>db.query("select public.guide_save_group($1,$2,$3)",[gid(1),changed,before]),/stale_group/); checks++;
  await login(1); await db.exec(`select public.admin_manage_guide('revoke','${uid(3)}')`);
  await login(3); await fail(`select public.guide_group_detail('${gid(1)}')`,/guide_required/);
  await fail(check,/guide_required/);
  await equal("select count(*)::int from public.guide_resource_links",0);
  await equal("select public.has_active_membership()",false);
  await equal("select count(*)::int from public.session_answers",0);
  await fail("select * from public.staff_member_directory('1기')",/cohort_access_required/);
  await assert.rejects(()=>db.query("select public.guide_save_group($1,$2,$3)",[gid(1),changed,before]),/guide_required/); checks++;
  await login(1); await db.exec(`select public.admin_manage_guide('approve','${uid(2)}',array['${gid(1)}']::uuid[]); select public.admin_manage_guide('revoke','${uid(2)}')`);
  await login(2); await equal(`select cohort from public.profiles where id=auth.uid()`,"1기");
  await equal("select public.has_active_membership()",true);
  await equal("select public.is_cohort_member('2기')",false);
  await login(1);
  await equal("select public.has_active_membership()",true);
  await equal("select public.membership_staff_context()->>'role'","admin");
  await equal("select public.is_cohort_member('2기')",true);
  await equal("select count(*)::int from public.cohorts",2);
  await equal("select jsonb_array_length(public.guide_groups())",2);
  await equal("select count(*)::int from public.staff_member_directory('2기')",0);
  const adminGroup = (await db.query(`select public.guide_group_detail('${gid(2)}') d`)).rows[0].d;
  const adminBefore = Object.fromEntries(["host_name","host_style","venue","duration_minutes","meetings"].map(k=>[k,adminGroup[k]]));
  await db.query("select public.guide_save_group($1,$2,$3)",[gid(2),{...adminBefore,venue:"운영자 수정"},adminBefore]); checks++;
  await equal(`select public.guide_group_detail('${gid(2)}')->>'venue'`,"운영자 수정");
  await db.exec(`reset role; update public.cohorts set ends_at=now()-interval '1 second'`);
  await login(1); await fail(`select public.admin_manage_guide('approve','${uid(2)}',array['${gid(1)}']::uuid[])`,/group_unavailable/);
  await db.exec(`reset role; update public.guide_accounts set status='active' where user_id='${uid(3)}'; insert into public.guide_assignments values('${gid(1)}','${uid(3)}')`);
  await login(3); await assert.rejects(()=>db.query("select public.guide_save_group($1,$2,$3)",[gid(1),changed,before]),/cohort_ended/); checks++;

  await login(1);
  await equal("select jsonb_array_length(public.admin_guide_overview()->'invitations')",0);
  await db.exec("reset role");
  const snapshot = (await db.query("select context from public.guide_audit where action='approve' order by id limit 1")).rows[0].context;
  assert.equal(snapshot.name,"신규 가이드"); checks++;
  assert.equal(snapshot.after_groups[0].cohort,"1기"); checks++;
  assert.ok(snapshot.after_groups[0].first_meeting_at); checks++;
  await db.exec("update public.talk_groups set name='변경 후 이름'");
  const preserved = (await db.query("select context from public.guide_audit where action='approve' order by id limit 1")).rows[0].context;
  assert.deepEqual(preserved,snapshot); checks++;
  await equal("select count(*)::int from public.guide_audit where action in ('invite','cancel_invite')",0);
  const savedCount = (await db.query("select count(*)::int n from public.guide_audit")).rows[0].n;
  await login(2);
  await fail("select public.admin_clear_guide_audit()",/admin_required/);
  await login(1);
  await db.exec("select public.admin_clear_guide_audit()");
  await equal("select jsonb_array_length(public.admin_guide_overview()->'audit')",0);
  await db.exec("reset role");
  await equal("select count(*)::int from public.guide_audit",savedCount);
  await db.exec(`insert into public.guide_audit(actor_id,action,target_id) values ('${uid(1)}','revoke','${uid(3)}')`);
  await login(1);
  await equal("select jsonb_array_length(public.admin_guide_overview()->'audit')",1);
  await login(null);
  await fail("select public.admin_clear_guide_audit()",/permission denied/);
  await fail(`select public.admin_guide_invitation_link('${cancelledId}')`,/permission denied/);
  console.log(`가이드 권한 검증 ${checks}개 통과`);
} finally { await db.close(); }
