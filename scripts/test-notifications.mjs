// npm.cmd install --prefix .codex-tmp/notify @electric-sql/pglite
// node scripts/test-notifications.mjs [--browser]  (브라우저 검증은 3000 포트를 비운 뒤 실행)
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "../.codex-tmp/notify/node_modules/@electric-sql/pglite/dist/index.js";

const db = new PGlite();
const migration = file => readFile(new URL("../supabase/migrations/" + file + ".sql", import.meta.url), "utf8");
const uid = n => "00000000-0000-0000-0000-00000000000" + n;
const asUser = (n, sql, args = []) => db.transaction(async tx => {
  await tx.query("select set_config('test.uid',$1,true)", [uid(n)]);
  await tx.exec("set local role authenticated");
  return (await tx.query(sql, args)).rows;
});
try {
  await db.exec(`
    create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create schema private; grant usage on schema auth,private to authenticated;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb default '{}',last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
    create function private.is_talk_admin() returns boolean language sql stable as $$select auth.uid()='${uid(1)}'$$;
    create table public.guide_accounts(user_id uuid,status text);
    create table public.profiles(id uuid,display_name text,cohort text);
    create table public.memberships(user_id uuid,status text,started_at timestamptz default now(),ended_at timestamptz);
    create table public.cohorts(name text primary key, ends_at timestamptz);
    create table public.talk_groups(id uuid primary key, cohort text,name text,venue text default '서울',duration_minutes int default 120);
    create table public.talk_group_members(group_id uuid,user_id uuid);
    create table public.talk_meetings(group_id uuid,week_number int,starts_at timestamptz,venue text,first_week_opens_at timestamptz,output_opens_at timestamptz);
    create table public.completed_talk_weeks(user_id uuid,cohort text,week_number int);
    create function private.member_view_group(text) returns uuid language sql stable as $$select group_id from public.talk_group_members where user_id=auth.uid()$$;
    create table public.activities(id uuid default gen_random_uuid(), title text,kind text,status text,closes_at timestamptz);
    create function public.has_active_membership() returns boolean language sql stable security definer as $$
      select exists(select from public.memberships where user_id=auth.uid() and status='active')$$;
    create function public.is_cohort_member(text) returns boolean language sql stable as $$select $1='1기'$$;
    create function public.my_talk_schedule(text)
    returns table(week_number int,group_name text,meeting_at timestamptz,due_at timestamptz,opens_at timestamptz,answered boolean)
    language plpgsql as $$begin
      if $1 is null then raise exception '기수 없음'; end if;
      return query select w,'토요일'::text,((now() at time zone 'Asia/Seoul')::date+w+time '14:00') at time zone 'Asia/Seoul',case when w=3 then ((now() at time zone 'Asia/Seoul')::date+time '23:59:59.999999') at time zone 'Asia/Seoul' else now()+interval '1 day' end,
      now()+case when w>3 then interval '2 days' else interval '-1 hour' end,false from generate_series(1,3) w;
    end$$;
    insert into auth.users(id) values ('${uid(1)}'),('${uid(2)}'),('${uid(3)}');
    insert into public.memberships(user_id,status) select id,case when id='${uid(3)}' then 'expired' else 'active' end from auth.users;
    insert into public.profiles select id,'독서친구','1기' from auth.users;
    insert into public.cohorts values ('1기',null);
    insert into public.talk_groups values ('${uid(4)}','1기','토요일'),('${uid(5)}','1기','일요일');
    insert into public.talk_group_members values ('${uid(4)}','${uid(2)}');
    insert into public.talk_meetings values
      ('${uid(4)}',1,'2035-01-02 14:00+09',E'테스트 서점\\n서울시 테스트로 1',null,null),
      ('${uid(4)}',3,'2035-01-16 14:00+09',null,null,null),
      ('${uid(5)}',1,'2035-01-02 16:00+09','다른 모임 장소',null,null);
  `);
  await db.exec(await migration("20260902010000_create_community_posts"));
  await db.exec(await migration("20260913000000_align_community_post_links"));
  await db.exec(await migration("20261224003312_community_feedback"));
  await db.exec(await migration("20261224003402_community_comments_cohort_index"));
  await db.exec(await migration("20261217041555_first_cohort_split_week_two_release"));
  await db.exec((await migration("20260920071950_meeting_based_talk_deadlines")).split("create or replace function public.talk_week_opens_at")[0]);
  await db.exec(await migration("20261223000000_member_notifications"));
  await db.exec(await migration("20261223053000_push_guide"));
  await db.exec(await migration("20261223060000_device_push_guide"));
  await db.exec(await migration("20261224004844_community_notifications"));
  const guide = async n => (await asUser(n,"select push_guide_account() as account"))[0].account;
  assert.equal(await guide(2),null);
  await db.exec("update auth.users set last_sign_in_at=now()");
  assert.equal(await guide(3),null);
  assert.equal(await guide(2),uid(2));
  // 예약 등록 및 호출 본문은 가짜 Vault와 로컬 함수로 확인한다.
  await db.exec(`
    create schema vault; create schema cron; create schema net;
    create table vault.decrypted_secrets(name text,decrypted_secret text);
    insert into vault.decrypted_secrets values ('readme_push_url','https://example.test/api/member-push'),('readme_push_token',repeat('x',32));
    create function cron.schedule(text,text,text) returns text[] language sql as $$select array[$2,$3]$$;
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)
      returns boolean language sql as $$select url='https://example.test/api/member-push' and headers->>'Authorization'='Bearer '||repeat('x',32)$$;
  `);
  const [cron,command] = (await db.exec(await readFile(new URL("../supabase/member-push-schedule.sql",import.meta.url),"utf8"))).at(-1).rows[0].schedule;
  assert.equal(cron,"0,5,10,15 0 * * *");
  assert.equal((await db.exec(command)).at(-1).rows[0].http_post,true);
  const feed = (n, read = []) => asUser(n,"select * from member_notifications($1)",[read]);
  assert.equal((await feed(1)).length,0);
  await assert.rejects(feed(3), /membership_required/);
  await assert.rejects(asUser(2,"insert into member_notices(title,body) values('회원','금지')"), /row-level security/);
  await assert.rejects(asUser(2,"select * from member_push_devices"), /permission denied/);
  await assert.rejects(asUser(2,"select * from claim_member_push('scheduled')"), /permission denied/);
  await db.exec("insert into member_push_devices(endpoint,user_id,auth,p256dh) select id::text,id,'a','p' from auth.users");
  assert.equal(await guide(1),uid(1));
  const claim = async (kind,id=null,at=null) => (await db.query("select * from claim_member_push($1,$2,coalesce($3::timestamptz,now()))",[kind,id,at])).rows;
  const scheduled = at => claim("scheduled",null,"2035-01-"+at+"+09");
  assert.equal((await scheduled("01 08:59")).length,0);
  const [meeting] = await scheduled("01 09:00");
  assert.equal(meeting.endpoint,uid(2));
  assert.match(meeting.body,/14:00.*테스트 서점.*서울시 테스트로 1/);
  assert.equal(meeting.href,"/my#my-confirmed-group");
  assert.equal((await scheduled("01 09:05")).length,0);
  await db.query("select release_scheduled_push($1,$2)",[meeting.endpoint,meeting.event_id]);
  assert.equal((await scheduled("01 09:10")).length,1);
  const [record] = await scheduled("03 09:00").then(rows=>rows.filter(r=>r.event_id.startsWith("record:")));
  assert.equal(record.href,"/membership/talk/1/2");
  assert.match(record.body,/실천 기록/);
  await db.query("select release_scheduled_push($1,$2)",[uid(2),"question:1기:3"]);
  await db.exec("update member_push_devices set muted='{question}'");
  assert.equal((await scheduled("03 09:00")).length,0);
  await db.exec("update member_push_devices set muted='{}'; insert into completed_talk_weeks select user_id,'1기',3 from talk_group_members");
  assert.equal((await scheduled("03 09:00")).length,0);
  await db.exec("delete from completed_talk_weeks");
  const [question] = await scheduled("03 09:00");
  assert.equal(question.href,"/membership/talk/1/3");
  assert.match((await scheduled("15 09:00"))[0].body,/장소 확정 전/);
  await db.exec("insert into completed_talk_weeks select user_id,'1기',3 from talk_group_members");
  assert.equal((await scheduled("14 09:00")).length,0);
  await db.exec("delete from completed_talk_weeks");
  assert.equal((await scheduled("14 08:59")).length,0);
  const [deadline] = await scheduled("14 09:00");
  assert.match(deadline.body,/오늘 23:59/);
  assert.equal(deadline.href,"/membership/talk/1/3");
  assert.equal((await scheduled("14 09:05")).length,0);
  assert.ok((await scheduled("17 09:00")).some(row=>row.href==="/membership/talk/1/4"));
  await db.query("insert into talk_meetings(group_id,week_number,starts_at,output_opens_at) values ($1,7,'2035-02-13 14:00+09','2035-02-16 00:00+09')",[uid(4)]);
  assert.equal((await claim("scheduled",null,"2035-02-14 09:00+09")).length,0);
  const [last] = await claim("scheduled",null,"2035-02-16 09:00+09");
  assert.equal(last.href,"/membership/talk/1/8");
  await db.exec("delete from talk_meetings where week_number=7");

  const [notice] = await asUser(1,"insert into member_notices(title,body) values('모임 안내','내용') returning id");
  assert.equal((await claim("notice",notice.id)).length,2);
  await db.exec("delete from member_notices");
  await db.exec("insert into activities(title,kind,status,closes_at) values('산책','gatherings','draft',now()+interval '1 day')");
  assert.deepEqual((await feed(2)).map(i=>i.item.split(':')[0]).sort(),["deadline","meeting","question","record"]);
  await db.exec("update activities set status='open'");
  const items = await feed(2);
  assert.equal(items.length,5);
  assert.match(items.find(i=>i.item.startsWith("meeting:")).detail,/테스트 서점/);
  const activity = items.find(i=>i.item.startsWith("activity:")).item.split(":")[1];
  assert.equal((await claim("activity",activity)).length,2);
  assert.equal((await claim("activity",activity)).length,0);
  assert.ok(items.some(i=>i.href==='/membership/talk/1/1'));
  await asUser(1,"select create_community_post('writing','제목','본문','','','')");
  const post = (await feed(2)).find(i=>i.item.startsWith('post:'));
  assert.ok(post && !post.seen);
  assert.deepEqual((await claim("post",post.item.split(":")[1])).map(d=>d.endpoint),[uid(2)]);
  const postId = post.item.split(":")[1];
  const feedback = async (n,action,id=null) => (await asUser(n,"select save_community_feedback($1,$2,$3,'테스트 댓글') as id",[postId,action,id]))[0].id;
  const reactions = async (n,read=[]) => (await feed(n,read)).filter(i=>/^(comment|empathy):/.test(i.item));
  const own = await feedback(1,"add");
  await feedback(1,"react");
  assert.deepEqual(await reactions(1),[]);
  assert.deepEqual(await claim("comment",String(own)),[]);
  await feedback(2,"react");
  await feedback(2,"react");
  const [heart] = await reactions(1);
  assert.equal(heart.title,"누군가 내 글에 공감했어요");
  assert.ok(!JSON.stringify(heart).includes(uid(2)));
  assert.deepEqual(await claim("empathy",postId),[]);
  const comment = await feedback(2,"add");
  const [target] = await claim("comment",String(comment));
  assert.equal(target.endpoint,uid(1));
  assert.equal(target.href,"/membership/community/"+postId+"?comment="+comment+"#comments");
  assert.deepEqual(await claim("comment",String(comment)),[]);
  assert.deepEqual(await reactions(2),[]);
  assert.equal((await reactions(1)).length,2);
  await reactions(1,[heart.item,target.event_id]);
  await feedback(2,"edit",comment);
  assert.ok((await reactions(1)).every(row=>row.seen));
  await feedback(2,"undo");
  await feedback(2,"delete",comment);
  assert.deepEqual(await reactions(1),[]);
  await db.exec("update member_push_devices set muted='{comment}'");
  const muted = await feedback(2,"add");
  assert.deepEqual(await claim("comment",String(muted)),[]);
  assert.equal((await reactions(1)).length,1);
  await feedback(2,"delete",muted);
  await db.exec("update member_push_devices set muted='{}'");
  console.log("댓글 작성자 제외·푸시 중복과 수신 설정, 익명 공감·취소, 읽음 유지 통과");
  await db.exec("update talk_meetings set starts_at=starts_at");
  assert.equal((await claim("change",uid(4))).length,0);
  await db.query("update talk_meetings set starts_at=starts_at+interval '1 hour' where group_id=$1 and week_number=1",[uid(4)]);
  const changes = await claim("change",uid(4));
  assert.equal(changes.length,1);
  assert.equal(changes[0].endpoint,uid(2));
  assert.match(changes[0].body,/일정 변경.*15:00/);
  assert.doesNotMatch(changes[0].body,/테스트 서점/);
  assert.equal((await claim("change",uid(4))).length,0);
  assert.ok(!(await feed(1)).some(i=>i.item.startsWith("change:")));
  await db.query("update talk_meetings set starts_at=now()+interval '1 day',venue='새 장소' where group_id=$1 and week_number=1",[uid(4)]);
  assert.match((await claim("change",uid(4)))[0].body,/일정·장소 변경.*새 장소/);
  await db.query("update talk_groups set duration_minutes=130 where id=$1",[uid(4)]);
  assert.match((await claim("change",uid(4)))[0].body,/소요 시간 변경.*130분/);
  await db.query("update talk_meetings set starts_at='2035-01-02 14:00+09', venue=$2 where group_id=$1 and week_number=1",[uid(4),"테스트 서점\n서울시 테스트로 1"]);
  await db.exec("delete from private.meeting_changes; delete from member_push_devices");
  await db.exec("update auth.users set last_sign_in_at=null");
  assert.ok((await feed(2,[post.item])).find(i=>i.item===post.item).seen);
  assert.ok((await feed(2)).find(i=>i.item===post.item).seen);
  assert.equal((await feed(1)).length,1);
  await db.exec("delete from community_posts;update activities set status='cancelled'");
  assert.equal((await feed(2)).length,4);
  if (process.argv.includes("--feedback")) {
    const { checkPermissions } = await import("./test-community-feedback.mjs");
    await checkPermissions(db, asUser);
  }
  await db.exec("update activities set status='open'");
  console.log("회원 권한, 일정, 모집 공개·취소, 작성자 제외, 읽음 저장, 삭제, 푸시 대상 검증 통과");
  if (process.argv.includes("--browser")) {
    const { runBrowser } = await import("./test-notifications-browser.mjs");
    await runBrowser(db,uid,asUser,feed);
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally { await db.close(); }
// Next 개발 서버의 파일 감시기가 검증 프로세스를 붙잡지 않게 한다.
if (process.argv.includes("--browser")) process.exit(process.exitCode ?? 0);
