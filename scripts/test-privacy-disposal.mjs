// node scripts/test-privacy-disposal.mjs tmp/guide-check/node_modules/@electric-sql/pglite/dist/index.js [--browser]
// --browser 실행 시 포트 3000을 비우고 Chrome과 scripts/server-monitor의 Playwright를 준비합니다.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
const sql = async (query, args=[]) => Object.values((await db.query(query,args)).rows[0])[0];
const overview = () => sql("select public.admin_disposal_overview()");
const dispose = (tokens, checks, phrase) => sql("select public.admin_dispose_records($1,$2,$3)", [tokens,checks,phrase]);
const checks = ["closed","notion","google","mail","retention","manual","nonmember"];
const user = { id: "00000000-0000-4000-8000-000000000001", app_metadata: { role: "admin" } };
const member={id:"00000000-0000-4000-8000-000000000002",email:"member@example.test",app_metadata:{}};
async function seedMember(){
  await db.exec(`
    insert into auth.users values('${member.id}','${member.email}','{}');
    insert into public.profiles values('${member.id}','테스트회원');
    insert into public.community_posts(user_id,display_name,title,content,external_url)
      values('${member.id}','옛 이름','남길 글','글 본문','https://example.test');
    insert into public.member_invitations values('${member.id}','${member.email}');
    insert into public.membership_applications(id,email,status) values(98,'${member.email}','approved');
  `);
}
async function verifyWithdrawal(){
  for(const query of ["auth.users where id='"+member.id+"'","public.profiles","public.member_invitations","public.membership_applications where id=98","private.withdrawals"])
    assert.equal(await sql("select count(*)::int from "+query),0);
  assert.equal(await sql("select count(*)::int from public.community_posts where user_id is null and display_name='탈퇴한 회원' and external_url is null and title='남길 글' and content in ('글 본문','수정')"),1);
  assert.equal(await sql("select count(*)::int from public.community_posts where title='동료 글'"),1);
  assert.equal(await sql("select count(*)::int from public.community_posts"),2);
}
const api = createServer(async (req,res) => {
  res.setHeader("Content-Type","application/json");
  const send = value => res.end(JSON.stringify(value));
  const path = req.url.split("?")[0].split("/").pop();
  if (path==="user") return send(req.headers.authorization==="Bearer member" ? member : user);
  if (path==="profiles") return send({onboarding_completed_at:"2026-01-01"});
  if (path==="token") {
    let raw="";
    for await(const part of req) raw+=part;
    if(JSON.parse(raw).password!=="valid-test"){
      res.statusCode=400;return send({message:"invalid_credentials"});
    }
    return send({access_token:"member",refresh_token:"test",token_type:"bearer",expires_in:3600,user:member});
  }
  if (["request_withdrawal","my_withdrawal","cancel_withdrawal","admin_withdrawals","finish_withdrawal"].includes(path)){
    let raw="";
    for await(const part of req) raw+=part;
    const p=JSON.parse(raw||"{}");
    try{
      if(path==="admin_withdrawals")return send(await sql("select public.admin_withdrawals($1)",[!!p.p_count_only]));
      if(path==="finish_withdrawal")return send(await sql("select public.finish_withdrawal($1,$2,$3,$4)",[p.p_id,p.p_revision,p.p_confirm,p.p_checks]));
      if(path==="request_withdrawal"){
        assert.equal(req.headers.apikey,"test-service");
        await db.exec("reset role; set role service_role");
        return send(await sql("select public.request_withdrawal($1)",[p.p_user]));
      }
      await db.exec(`set test.uid='${member.id}'; set test.claims='{}'`);
      return send(path==="cancel_withdrawal"?await sql("select public.cancel_withdrawal($1)",[p.p_id]):await sql("select public.my_withdrawal()"));
    } catch(e){console.error(e.message);res.statusCode=400;return send({message:e.message});}
    finally{await db.exec(`reset role; set role authenticated; set test.uid='${user.id}'; set test.claims='{"app_metadata":{"role":"admin"}}'`);}
  }
  if (path==="admin_referral_totals") return send((await db.query("select * from public.admin_referral_totals()")).rows);
  if (path==="admin_disposal_overview") {
    let raw="";
    for await (const chunk of req) raw+=chunk;
    return send(JSON.parse(raw || "{}").p_count_only ? await sql("select public.admin_disposal_overview(true)") : await overview());
  }
  if (path==="admin_dispose_records") {
    let raw="";
    for await (const chunk of req) raw+=chunk;
    const input=JSON.parse(raw);
    try { return send(await dispose(input.p_tokens,input.p_checks,input.p_confirm)); }
    catch (e) { res.statusCode=400; return send({ message:e.message }); }
  }
  send([]);
});
let browser, next;
try {
  await db.exec(`
    create role service_role; create role anon; create role authenticated;
    create schema auth; create schema private;
    create function auth.jwt() returns jsonb language sql as $$ select current_setting('test.claims')::jsonb $$;
    create table public.interview_slots(id int primary key, starts_at timestamptz);
    create table public.interview_applications(id uuid default gen_random_uuid(),slot_id int,name text, phone text,
      status text, no_show boolean,updated_at timestamptz default now());
    create table public.membership_applications(id bigint,name text,phone text,cohort text,status text,reviewed_at timestamptz default now());
    create table private.cohort_transitions(application_id bigint);
    create table public.operations_state(key text primary key,value jsonb);
    create table public.operations_worker_lock(expires_at timestamptz);
    insert into public.interview_slots values(1,now()-interval '2 days'),(2,now()-interval '4 months'),(3,now()+interval '2 days');
    insert into public.interview_applications(slot_id,name,phone,status,no_show) values
      (1,'취소예시','01011110001','cancelled',false),(1,'보류예시','01011110002','booked',true),
      (2,'만료예시','01011110003','booked',true),(3,'예정예시','01011110004','booked',false),
      (1,'확인예시','01011110005','booked',false),(1,'승인예시','01011110006','booked',false);
    insert into public.membership_applications(id,name,phone,cohort,status) values
      (1,'거절예시','01011110007','1기','rejected'),(2,'승인예시','01011110006','1기','approved'),
      (3,'대기예시','01011110009','1기','pending'),(4,'전환예시','01011110010','2기','rejected');
    insert into private.cohort_transitions values(4);
    insert into public.operations_state select 'calendar:'||id,'{"status":"cancelled"}' from public.interview_applications where name='취소예시';
    insert into public.operations_state values('unrelated','{}');
  `);
  await db.exec(await readFile("supabase/migrations/20261218011840_review_privacy_disposal.sql","utf8"));
  await db.exec(`
    create schema cron;
    create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
    create table public.cohorts(name text primary key,application_open boolean,ends_at timestamptz);
    insert into public.cohorts values ('1기',false,null),('2기',true,null);
    alter table public.membership_applications add column referral_sources text[], add column referral_other text;
    update public.membership_applications set referral_sources=array['기타','지인 소개'],referral_other='비공개 원문' where id=1;
    update public.membership_applications set cohort='2기',referral_sources=array['인스타그램'] where id=2;
  `);
  await db.exec(await readFile("supabase/migrations/20261218005601_separate_referral_reporting.sql","utf8"));
  const count = (cohort,source="") => sql("select total::int from private.referral_totals where cohort=$1 and source=$2",[cohort,source]);
  assert.equal(await count("1기"),1);
  assert.equal(await count("1기","지인 소개"),1);
  assert.equal(await sql("select referral_other is null and referral_sources is null from public.membership_applications where id=1"),true);
  assert.equal(await sql("select referral_sources is not null from public.membership_applications where id=2"),true);
  await db.exec("update public.membership_applications set cohort='2기', referral_sources=array['인스타그램','기타'], referral_other='샘플' where id=3");
  assert.equal(await count("2기"),2);
  assert.equal(await count("2기","인스타그램"),2);
  await db.exec("update public.cohorts set application_open=false where name='2기'; update public.cohorts set application_open=true where name='2기'");
  assert.equal(await sql("select count(*)::int from public.membership_applications where referral_sources is not null or referral_other is not null"),0);
  assert.equal(await count("2기"),2);
  await db.exec("set role service_role");
  assert.equal(await sql("select public.operations_disposal_count()"),4);
  await db.exec(`reset role; set role anon; set test.claims='{}'`);
  await assert.rejects(sql("select public.operations_disposal_count()"),/permission denied/);
  await assert.rejects(sql("select * from public.admin_referral_totals()"),/permission denied/);
  await assert.rejects(overview,/permission denied/);
  await assert.rejects(dispose(["x"],checks,"1건 파기"),/permission denied/);
  await db.exec("reset role; set role authenticated");
  await assert.rejects(overview,/admin_required/);
  await assert.rejects(sql("select * from public.admin_referral_totals()"),/admin_required/);
  await assert.rejects(dispose(["x"],checks,"1건 파기"),/admin_required/);
  await db.exec(`set test.claims='{"app_metadata":{"role":"admin"}}'`);
  const rows=(await overview()).rows;
  assert.equal(rows.length,5);
  assert.equal(await sql("select public.admin_disposal_overview(true)"),4);
  const token=name=>rows.find(row=>row.name===name+"예시").token;
  const cancelled=token("취소"),rejected=token("거절");
  for (const list of [[token("보류")],[cancelled,cancelled],[cancelled,"bad"]]) {
    await assert.rejects(dispose(list,checks,list.length+"건 파기"),/selection_changed/);
  }
  await assert.rejects(dispose([cancelled],checks.slice(0,5),"1건 파기"),/selection_changed/);
  await assert.rejects(dispose([token("확인")],checks.slice(0,6),"1건 파기"),/selection_changed/);
  await assert.rejects(dispose([rejected],[],"1건 파기"),/confirmation_required/);
  await assert.rejects(dispose([rejected],checks,"2건 파기"),/confirmation_required/);
  await db.exec("reset role; insert into public.operations_worker_lock values(now()+interval '1 minute'); set role authenticated");
  await assert.rejects(dispose([cancelled],checks,"1건 파기"),/worker_busy/);
  await db.exec("reset role; delete from public.operations_worker_lock; update public.membership_applications set status='approved' where id=1; set role authenticated");
  await assert.rejects(dispose([cancelled,rejected],checks,"2건 파기"),/selection_changed/);
  assert.equal((await overview()).history.length,0);
  await db.exec("reset role; update public.membership_applications set status='rejected' where id=1; set role authenticated");
  await assert.rejects(dispose([rejected],checks,"1건 파기"),/selection_changed/);
  await db.exec("begin");
  assert.equal(await dispose([cancelled,token("만료")],checks,"2건 파기"),2);
  assert.equal((await overview()).history[0].total,2);
  await db.exec("reset role");
  assert.equal(await sql("select count(*)::int from public.operations_state"),1);
  assert.equal(await sql("select count(*)::int from public.membership_applications"),4);
  await db.exec("rollback");
  console.log("권한, 전환·승인 보호, 보류, 동기화, 동시 변경, 일괄 파기 및 이력 검증 통과");
  await db.exec(`
    reset role;
    create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
    set test.uid='${user.id}';
    create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb);
    insert into auth.users values('${user.id}','admin@example.test','{"role":"admin"}');
    create table public.profiles(id uuid references auth.users on delete cascade,full_name text);
    create table public.community_posts(id serial primary key,user_id uuid not null references auth.users on delete cascade,
      display_name text,title text,content text,book_title text,book_author text,external_url text);
    insert into public.community_posts(user_id,title) values('${user.id}','동료 글');
    alter table private.cohort_transitions add column user_id uuid;
    alter table public.membership_applications add column email text;
    create table public.guide_assignments(user_id uuid);
    create table public.activities(host_id uuid);
    create table public.activity_registrations(user_id uuid,reviewed_by uuid,status text,refund_status text);
    create table public.activity_proposals(user_id uuid);
    create table public.member_invitations(claimed_by uuid,email text);
    create table public.guide_invitations(claimed_by uuid,created_by uuid);
    create table public.guide_audit(actor_id uuid);
  `);
  await db.exec(await readFile("supabase/migrations/20261218011846_member_withdrawal.sql","utf8"));
  await db.exec(`begin; set role authenticated; set test.claims='{}'`);
  await assert.rejects(sql("select public.admin_withdrawals()"),/admin_required/);
  await db.exec("rollback; set role authenticated");
  await assert.rejects(sql("select public.request_withdrawal($1)",[member.id]),/permission denied/);
  await db.exec("reset role");
  await seedMember();
  await db.exec("set role service_role");
  const id=await sql("select public.request_withdrawal($1)",[member.id]);
  assert.equal(await sql("select public.request_withdrawal($1)",[member.id]),null);
  await db.exec("reset role; set role authenticated");
  const loadWithdrawal=async()=> (await sql("select public.admin_withdrawals()"))[0];
  const finish=(revision,checks=["identity","external","settled","posts"])=>sql("select public.finish_withdrawal($1,$2,'탈퇴 처리',$3)",[id,revision,checks]);
  const original=await loadWithdrawal();
  assert.equal(await sql("select public.cancel_withdrawal($1)",[id]),null);
  await assert.rejects(finish(original.revision,["identity","external","settled"]),/confirmation_required/);
  await db.exec(`reset role; update public.community_posts set content='수정' where user_id='${member.id}'; set role authenticated`);
  await assert.rejects(finish(original.revision),/request_changed/);
  await db.exec(`reset role; insert into public.guide_assignments values('${member.id}'); set role authenticated`);
  await assert.rejects(finish((await loadWithdrawal()).revision),/request_changed/);
  await db.exec("reset role; delete from public.guide_assignments; set role authenticated");
  await db.exec(`reset role; insert into public.operations_worker_lock values(now()+interval '1 minute'); set role authenticated`);
  await assert.rejects(finish((await loadWithdrawal()).revision),/worker_busy/);
  await db.exec("reset role; delete from public.operations_worker_lock");
  assert.equal(await sql("select display_name from public.community_posts where user_id=$1",[member.id]),"옛 이름");
  await db.exec("set role authenticated");
  assert.equal(await finish((await loadWithdrawal()).revision),true);
  await db.exec("reset role");
  await verifyWithdrawal();
  await db.exec("delete from public.community_posts where user_id is null; set role authenticated");
  console.log("탈퇴 권한·중복·내용 변경·가이드 보호·게시글 보존 통과");
  if (process.argv.includes("--browser")) {
    api.listen(0,"127.0.0.1");
    await once(api,"listening");
    next=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","-H","127.0.0.1","-p","3000"],{
      env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:"+api.address().port,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"local-test",SUPABASE_SECRET_KEY:"test-service",RESEND_API_KEY:""},stdio:["ignore","pipe","inherit"]
    });
    await new Promise((resolve,reject)=>{
      next.on("exit",()=>reject(Error("서버 시작 실패")));
      next.stdout.on("data",data=>{if(data.toString().includes("Ready in"))resolve();});
    });
    const { chromium }=createRequire(new URL("./server-monitor/package.json",import.meta.url))("playwright");
    browser=await chromium.launch({channel:"chrome"});
    const site="http://127.0.0.1:3000";
    for (const [width,name] of [[1280,"취소예시"],[390,"거절예시"]]) {
      const page=await browser.newPage({viewport:{width,height:850}});
      page.setDefaultTimeout(12000);
      const session={access_token:"test",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user};
      await page.context().addCookies([{name:"sb-127-auth-token",value:"base64-"+Buffer.from(JSON.stringify(session)).toString("base64url"),url:site}]);
      await page.goto(site+"/admin");
      const entry=page.locator('a[href="/admin/privacy"]');
      assert.match(await entry.innerText(),width===1280?/파기 검토 4건/:/파기 검토 3건/);
      assert.equal(await page.locator('main a[href^="/admin/"]').last().getAttribute("href"),"/admin/privacy");
      await entry.click();
      const checkbox=text=>page.getByRole("checkbox",{name:new RegExp(text)});
      const button=label=>page.getByRole("button",{name:label,exact:true});
      await checkbox("보류예시").waitFor();
      assert.ok(await checkbox("보류예시").isDisabled());
      await checkbox(name).check();
      await button("선택한 기록 검토").click();
      await button("취소").click();
      assert.ok(await checkbox(name).isChecked());
      await button("선택한 기록 검토").click();
      await button("다음 단계").click();
      assert.equal(await button("영구 파기").count(),0);
      for (const check of await page.getByRole("dialog").getByRole("checkbox").all()) await check.check();
      await button("다음 단계").click();
      await page.getByRole("textbox").fill("2건 파기");
      assert.ok(await button("영구 파기").isDisabled());
      await page.getByRole("textbox").fill("1건 파기");
      await button("영구 파기").click();
      await page.getByText("홈페이지 기록 1건 파기를 완료했습니다.").waitFor();
      await page.reload();
      await checkbox("보류예시").waitFor();
      assert.equal(await checkbox(name).count(),0);
      assert.equal((await overview()).history.length,width===1280?1:2);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.goto(site+"/admin/applications");
      await page.getByText("1기 유입 경로 통계 · 응답 1건").click();
      await page.getByText("지인 소개", {exact:true}).waitFor();
      await page.locator("main select").selectOption("2기");
      await page.getByText("2기 유입 경로 통계 · 응답 2건").waitFor();
      await page.locator("main details").getByText("인스타그램",{exact:true}).waitFor();
      assert.ok(!(await page.locator("main").innerText()).includes("비공개 원문"));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await db.exec("reset role; delete from public.community_posts where user_id is null");
      await seedMember();
      await db.exec("set role authenticated");
      const switchUser=async u=>page.context().addCookies([{name:"sb-127-auth-token",url:site,value:"base64-"+Buffer.from(JSON.stringify({
        ...session,user:u,access_token:u===member?"member":"test"
      })).toString("base64url")}]);
      await switchUser(member);
      await page.goto(site+"/my/settings",{waitUntil:"networkidle"});
      const submitWithdrawal=async (password)=>{
        if(!await page.locator('input[name="password"]').isVisible())await page.locator("main summary").click();
        assert.equal(await page.locator("main input[type=radio]").count(),0);
        await page.getByText(/삭제하고 싶은 글은 탈퇴 전에/).waitFor();
        await page.locator('input[name="password"]').fill(password);
        await button("탈퇴 신청하기").click();
      };
      await submitWithdrawal("wrong");
      await page.getByText("비밀번호를 확인하고 다시 시도해 주세요.").waitFor();
      await submitWithdrawal("valid-test");
      await button("탈퇴 신청 취소").waitFor();
      await page.reload({waitUntil:"networkidle"});
      const cancelledRequest=(await loadWithdrawal());
      await button("탈퇴 신청 취소").click();
      await page.getByText("회원 탈퇴",{exact:true}).waitFor();
      await submitWithdrawal("valid-test");
      await button("탈퇴 신청 취소").waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await assert.rejects(sql("select public.finish_withdrawal($1,$2,'탈퇴 처리',$3)",[cancelledRequest.id,cancelledRequest.revision,["identity","external","settled","posts"]]),/request_changed/);
      await switchUser(user);
      await page.goto(site+"/admin",{waitUntil:"networkidle"});
      assert.match(await entry.innerText(),/탈퇴 신청 1건/);
      await entry.click();
      const review=page.locator("details").filter({hasText:member.email});
      await review.locator("summary").click();
      await review.getByText(/작성자는 ‘탈퇴한 회원’/).waitFor();
      assert.equal(await review.getByText("글 본문").count(),1);
      for (const check of await review.getByRole("checkbox").all()) await check.check();
      await review.getByRole("textbox").fill("탈퇴 처리");
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      page.once("dialog",dialog=>dialog.dismiss());
      await button("탈퇴 최종 처리").click();
      assert.ok(await review.isVisible());
      page.once("dialog",dialog=>dialog.accept());
      await button("탈퇴 최종 처리").click();
      await page.getByText("회원 탈퇴 처리를 완료했습니다.").waitFor();
      await page.reload();
      await page.getByText("회원 탈퇴 신청 0건").waitFor();
      await db.exec("reset role");
      await verifyWithdrawal();
      await db.exec("set role authenticated");
      console.log(width,"회원 신청·취소·재신청·관리자 최종 처리·게시글 및 계정 재조회 통과");
      await page.close();
      console.log(width,"관리자 진입·파기 취소·확인·재조회 통과");
    }
  }
} catch (error) {
  console.error(error.message,error.where??"",error.stack?.split("\n").slice(1,4).join("\n"));
  process.exitCode=1;
} finally {
  await browser?.close();
  next?.kill();
  api.close();
  await db.close();
}
