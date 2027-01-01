// 3000번 포트를 비운 뒤 node scripts/test-form-retry.mjs 실행. Chrome과 scripts/server-monitor의 Playwright가 필요합니다.
// 실제 페이지와 서버 액션을 거치되 인증·저장은 메모리에서 처리하고 외부 알림은 끕니다.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";

const { chromium } = createRequire(new URL("./server-monitor/package.json", import.meta.url))("playwright");
const site = "http://127.0.0.1:3000";
const reflection = readFileSync("supabase/migrations/20261221010000_first_cohort_week_eight_reflection.sql", "utf8").split("'")[1];
let reflectionAnswer;
const user = { id: "12345678-1234-4234-8234-123456789abc", app_metadata: {}, user_metadata: {} };
const slots = [1, 2].map(slot_id => ({
  slot_id, is_available: true, starts_at: new Date(Date.now() + (72 + slot_id) * 3600000).toISOString()
}));
const groups = [1, 2].map(i => ({
  id: user.id.slice(0, -1) + i, host_name: "테스트" + i, duration_minutes: 180, meetings: []
}));
let post, failSave, saved;
let booking, limited, notifications, quotaKeys;
const token = "00000000-0000-4000-8000-000000000012";
let schedules = [], scheduleRequests;
let deleted, deleteRequests;
// node scripts/test-form-retry.mjs --reapply 로 재참여 흐름만 확인합니다.
const approvalOnly = process.argv.includes("--approval");
const interviewOnly = process.argv.includes("--interview");
// node scripts/test-form-retry.mjs --reapply-login 으로 입금 확인 전후의 로그인 이동만 검증합니다.
const loginOnly = process.argv.includes("--reapply-login");
const feeOnly = process.argv.includes("--fee");
const scheduleOnly = process.argv.includes("--schedule");
const reapply = scheduleOnly || feeOnly || loginOnly || approvalOnly || process.argv.includes("--reapply");
let missingDetails = false;
let signup, futureTerms, terms, payment, scheduleReady = !reapply;
const invitationTerms = () => terms && terms.opens <= "2026-12-21" ? {...terms,report_only:!recruiting()} : null;
const recruiting = () => !reapply || !!terms && terms.opens <= "2026-12-21" && terms.closes >= "2026-12-21";
let application, guideGroup, noShow = false, resources = [];
const answer = { question_number: 1, user_id: user.id, display_name: "테스트", content: "내 기존 답변", updated_at: new Date().toISOString() };
const api = createServer(async (req, res) => {
  const path = req.url.split("?")[0].split("/").at(-1);
  res.setHeader("Content-Type", "application/json");
  const send = value => res.end(JSON.stringify(value));
  if (["book_interview_with_management","submit_invited_application","manage_interview_booking","take_application_quota"].includes(path)) {
    assert.equal(req.headers.apikey, "local-secret");
  }
  switch (path) {
    case "take_application_quota": {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { p_scope, p_hash } = JSON.parse(body);
      assert.match(p_hash, /^[a-f0-9]{64}$/);
      if (p_scope === "alimtalk") {
        quotaKeys.add(p_hash);
        return send(notifications.length < 5);
      }
      return send(limited !== p_scope);
    }
    case "test-webhook": {
      let body = "";
      for await (const chunk of req) body += chunk;
      notifications.push(JSON.parse(body).type);
      return send(true);
    }
    case "get_interview_booking": return send([booking]);
    case "manage_interview_booking": {
      let body = "";
      for await (const chunk of req) body += chunk;
      const data = JSON.parse(body);
      assert.equal(data.p_token, token);
      if (data.p_action === "cancel") Object.assign(booking, { status: "cancelled", can_manage: false });
      else Object.assign(booking, slots[data.p_slot_id-1]);
      return send([booking]);
    }
    case "admin_list_cohorts": return send(schedules);
    case "talk_groups": {
      const group = {...groups[0],name:"토요일 오후",cohort:"2기",venue:scheduleReady?"서울":"",application_open:scheduleReady};
      return send(req.url.includes("id=eq.") ? group : req.url.includes("cohort=eq.2") ? [group] : []);
    }
    case "talk_meetings": return send(scheduleReady ? groups[0].meetings.map(m=>({...m,group_id:groups[0].id})) : []);
    case "admin_save_talk_group": {
      let body = "";
      for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      assert.equal(input.p_cohort,"2기");
      assert.equal(input.p_application_open,true);
      assert.equal(input.p_venue,"서울");
      assert.equal(input.p_meetings.length,4);
      groups[0].meetings = input.p_meetings;
      scheduleReady = true;
      return send(null);
    }
    case "admin_save_cohort": {
      let body = "";
      for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      scheduleRequests.push(input);
      const existing = schedules.find(row => row.name === input.p_name);
      if (!input.p_original && existing) {
        res.statusCode = 400;
        return send({ message: "cohort_exists" });
      }
      const row = { name: input.p_name, starts_at: input.p_starts_at, ends_at: input.p_ends_at, application_open: input.p_application_open, member_count: 0 };
      if (existing) Object.assign(existing, row);
      else schedules.push(row);
      return send(null);
    }
    case "recruitment_schedule": {
      assert.equal(req.headers.apikey,"local-secret");
      let body = "";
      for await (const chunk of req) body += chunk;
      const cohort = schedules.find(s => s.name === JSON.parse(body).p_cohort);
      return send(cohort ? {starts_at:cohort.starts_at,groups:scheduleReady ? [{region:"서울",minutes:180,meetings:groups[0].meetings}] : []} : null);
    }
    case "recruitment_open": return send(recruiting());
    case "application_receipt": {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      assert.equal(req.headers.apikey,"local-secret");
      const {p_user,p_payment} = JSON.parse(raw);
      if (!payment?.confirmed_at) return send(null);
      if (!p_user) return send(!application && payment.application_token === p_payment ? {fee:payment.fee} : null);
      assert.equal(p_user,user.id);
      return send(["pending","approved"].includes(application?.status) ? {approved:application.status==="approved",fee:payment.fee,name:application.name,group:groups.find(g=>g.id===application.group_id)} : null);
    }
    case "invitation_terms": return send(invitationTerms());
    case "reapply_settings":
    case "report_guest_payment":
    case "signup_reapply":
    case "admin_reapply_queue":
    case "report_reapply":
    case "my_reapply":
    case "admin_reapply": {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const data = JSON.parse(raw || "{}");
      if (path === "reapply_settings") {
        if (req.method === "POST") {
          if (data.cohort === "3기") futureTerms = data;
          else terms = data;
        }
        return send([terms,futureTerms].filter(Boolean));
      }
      if (path === "signup_reapply") {
        assert.ok(recruiting() && !signup);
        assert.equal(data.p_phone,"01012345678");
        signup = {id:token,source:"1기",cohort:data.p_cohort,phone:data.p_phone,signed_at:"2026-12-21T16:00:00Z",fee:terms.fee,name:"검증 회원",awaiting_payment:true};
        return send(signup);
      }
      if (path === "admin_reapply_queue") {
        if (data.p_count_only) return send(signup && !payment ? 1 : 0);
        if (!payment) return send(signup ? [signup] : []);
      }
      if (path === "my_reapply") return send(!reapply ? { state:"confirmed", cohort:"2기" } :
        payment ? { ...payment, defaults:missingDetails ? {name:"검증 회원"} : {name:"검증 회원",phone:"01011112222",birthYear:1970}, state: application?.status ?? (payment.confirmed_at ? (scheduleReady ? "confirmed" : "scheduling") : "waiting") } :
        invitationTerms() ? { ...invitationTerms(), signed_at:signup?.signed_at, phone:"01012345678", state:"open", name:"검증 회원" } : null);
      if (path === "report_reapply" || path === "report_guest_payment") {
        if(path==="report_reapply") assert.ok(signup);
        assert.equal(data.p_account,terms.account);
        payment = { id:token, source:"1기", cohort:"2기", payer:data.p_payer, fee:terms.fee, name:"검증 회원",
          requested_at:new Date().toISOString(), email:user.email, phone:"01012345678", note:"" };
        if(path==="report_guest_payment") {
          assert.ok(data.p_request && !("p_email" in data));
          Object.assign(payment,{source:"신규",name:data.p_name,email:null,phone:null});
        }
        return send(payment);
      }
      if (data.p_action === "count") return send(payment && !payment.confirmed_at ? 1 : 0);
      if (!payment) return send([]);
      if (data.p_action === "confirm") Object.assign(payment,{confirmed_at:new Date().toISOString(),application_token:payment.source==="신규"?crypto.randomUUID():null});
      if (data.p_action === "undo") Object.assign(payment,{confirmed_at:null,application_token:null});
      if (data.p_action === "note") payment.note = data.p_note;
      return send([{...payment, application_id:application?.id,status:application?.status}]);
    }
    case "token": return send({access_token:"test",refresh_token:"test",expires_in:3600,token_type:"bearer",user});
    case "user": return send(user);
    case "profiles": {
      const profile = { display_name: "테스트", cohort: "1기", onboarding_completed_at: "2026-01-01" };
      return send(req.headers.accept?.includes("vnd.pgrst.object") ? profile : [profile]);
    }
    case "my_guide_status": return send("active");
    case "guide_resource_links": {
      if (req.method!=="DELETE") return send(resources);
      const id = new URL(req.url, site).searchParams.get("id").slice(3);
      assert.equal(user.app_metadata.role,"admin");
      assert.ok(resources.some(row => row.id===id));
      resources=resources.filter(row=>row.id!==id);
      return send({id});
    }
    case "has_active_membership": return send(true);
    case "my_talk_schedule": {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(Date.now());
      return send(["2026-01-02", today, "2099-01-01"].map((date, i) => ({
        week_number: i+1, opens_at: "2026-01-01", due_at: date+"T23:59:00+09:00", answered: i===0 && !deleted
      })).concat({ week_number: 8, opens_at: "2026-01-01", due_at: null, answered: false }));
    }
    case "talk_followup_questions": {
      const questions = [2, 3].map(question_number => ({ question_number, prompt: "테스트 질문" }));
      if (new URL(req.url, site).searchParams.get("week_number") === "eq.8") questions.push({ question_number: 4, prompt: reflection });
      return send(questions);
    }
    case "save_talk_question_answer": {
      let body = "";
      for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      assert.deepEqual([input.target_cohort, input.target_week, input.target_question], ["1기", 8, 4]);
      reflectionAnswer = { ...answer, question_number: 4, content: input.target_content };
      return send(null);
    }
    case "talk_question_answers":
      if (new URL(req.url, site).searchParams.get("week_number") === "eq.8") return send(reflectionAnswer ? [reflectionAnswer] : []);
      return send(deleted ? [] : [answer, { ...answer, user_id: "peer", content: "동료의 글" }]);
    case "talk_question_peer_count": return send(1);
    case "delete_my_talk_answer":
      deleteRequests++;
      if (failSave) {
        res.statusCode = 400;
        return send({ message: "test_failure" });
      }
      deleted = true;
      return send(null);
    case "membership_staff_context": return send({ role: "member", cohorts: [] });
    case "community_posts": return send(post ? [post] : []);
    case "membership_group_options": return send(scheduleReady ? groups : []);
    case "admin_list_membership_applications": return send(application && !application.archived_at ? [application] : []);
    case "admin_archived_applications": return send(application?.archived_at ? [application] : []);
    case "archive_membership_application":
    case "restore_membership_application": {
      let body="";
      for await (const part of req) body+=part;
      const input=JSON.parse(body);
      assert.equal(input.p_application_id,application.id);
      if(path==="restore_membership_application")assert.equal(input.p_archived_at,application.archived_at);
      application.archived_at=input.p_archived_at ? null : new Date().toISOString();
      return send(true);
    }
    case "review_membership_application": {
      let body = "";
      for await (const chunk of req) body += chunk;
      const review = JSON.parse(body);
      application.status = review.p_decision;
      application.scheduled = application.returning_member && review.p_decision === "approved" && review.p_application_id === application.id;
      return send(null);
    }
    case "cancel_cohort_transition":
      application.scheduled = false;
      application.status = "pending";
      return send(null);
    case "cohort_transitions": return send(application?.scheduled ? [{ id: user.id,
      user_id: user.id, display_name: "테스트", source_cohort: "1기", target_cohort: "2기",
      ends_at: "2027-02-14T14:59:59Z", group_name: "토요일"
    }] : []);
    case "admin_guide_overview": return send({
      people: [{ id: user.id, name: "가이드", nickname: "테스트", email: "test@example.test",
        ready: true, status: "active", cohort: "1기", groups: [groups[0].id], scheduled_group: guideGroup }],
      groups: groups.map((g,i) => ({ ...g, name: "토요일", cohort: (i+1)+"기", ended: false })), invitations: [], audit: []
    });
    case "admin_manage_guide": {
      let body = "";
      for await (const chunk of req) body += chunk;
      guideGroup = JSON.parse(body).p_groups[0];
      return send(user.id);
    }
    case "admin_list_interview_applications": return send([{ id: user.id, name: "테스트", status: "booked", phone: "01000000000",
      starts_at: "2026-01-01T00:00:00Z", created_at: "2025-12-20T00:00:00Z", no_show: noShow }]);
    case "admin_set_interview_no_show": {
      let body = "";
      for await (const chunk of req) body += chunk;
      noShow = JSON.parse(body).p_no_show;
      return send(null);
    }
    case "list_interview_calendar_slots": return send(slots);
    case "create_community_post":
    case "update_community_post":
    case "submit_invited_application":
    case "book_interview_with_management": {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (failSave) {
        res.statusCode = 400;
        return send({ message: typeof failSave === "string" ? failSave : path === "book_interview_with_management" ? "slot_unavailable" : "test_failure" });
      }
      saved.push(JSON.parse(body));
      const data = saved.at(-1);
      if (path === "book_interview_with_management") {
        booking = { ...slots[data.p_slot_id - 1], management_token: token, name: data.p_name, phone: "010-0000-0000", status: "booked", can_manage: true };
        return send([booking]);
      }
      if (path === "submit_invited_application") {
        if (reapply) {
          assert.ok(payment.confirmed_at);
          if(payment.source==="신규"){
            assert.equal(data.p_user,null);
            assert.equal(data.p_payment,payment.application_token);
            assert.equal(data.p_name,payment.name);
            payment.email=data.p_email;
          } else {
            assert.equal(data.p_user,user.id);
            assert.equal(data.p_referral_sources,null);
            assert.equal(data.p_name,"검증 회원");
            assert.equal(data.p_birth_year,1970);
            assert.equal(data.p_phone,"01012345678");
          }
          application = { id:2, status:"pending", cohort:"2기", active_cohort:payment.source==="신규" ? null : "1기", returning_member:payment.source!=="신규",
            name:data.p_name,email:data.p_email,group_id:data.p_group_id,created_at:new Date().toISOString() };
        }
        return send(true);
      }
      post = { ...post, category: data.p_category, title: data.p_title, content: data.p_content,
        book_title: data.p_book_title, book_author: data.p_book_author, external_url: data.p_external_url };
      return send(post.id);
    }
    default: return send([]);
  }
});

let next, browser;
try {
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", "3000"], {
    env: { ...process.env, NEXT_PUBLIC_SITE_URL: site, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + api.address().port,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-test", RESEND_API_KEY: "", INTERVIEW_ADMIN_EMAIL: "",
      SUPABASE_SECRET_KEY: "local-secret", VERCEL: "", INTERVIEW_CONFIRMATION_WEBHOOK_URL: "http://127.0.0.1:" + api.address().port + "/test-webhook", INTERVIEW_CONFIRMATION_WEBHOOK_TOKEN: "" },
    stdio: ["ignore", "pipe", "inherit"]
  });
  await new Promise((resolve, reject) => {
    next.on("exit", () => reject(new Error("테스트 서버 시작 실패")));
    next.stdout.on("data", chunk => { if (chunk.toString().includes("Ready in")) resolve(); });
  });
  browser = await chromium.launch({ channel: "chrome" });
  for (const width of [1280, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    let page = await context.newPage();
    const session = { access_token: "test", refresh_token: "test", expires_at: Math.floor(Date.now()/1000) + 3600, user };
    notifications = [];
    quotaKeys = new Set();
    application = null;
    user.email = "member@example.test";
    const cookie = { name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: site };
    if (reapply) {
      signup = futureTerms = terms = payment = null;
      scheduleRequests = [];
      scheduleReady = false;
      saved = [];
      schedules = [{name:"2기",starts_at:"2027-03-01T00:00:00+09:00",ends_at:null,application_open:true,member_count:0}];
      await page.context().addCookies([cookie]);
      context.setDefaultTimeout(15000);
      context.on("dialog", d => d.accept());
      await context.addInitScript(() => { navigator.clipboard.writeText = async value => {window.copiedLink = value}; });
      const checkText = async path => {
        await click("안내 문자 복사");
        await page.getByText("복사했어요. 안내할 분에게 문자로 보내 주세요.").waitFor();
        const text = await page.evaluate(()=>window.copiedLink);
        assert.ok(text.includes("2기 참여가 확정되었습니다."));
        assert.ok(text.includes(path === "/signup" ? "가입 신청서에 작성한 이메일" : "기존 계정"));
        assert.ok(text.endsWith(site + path));
        assert.equal(await page.getByText("참여 확정 메일 재발송").count(),0);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      };
      const copyLink = async () => {
        await click("가입 신청서 링크 복사");
        await page.getByText("복사했어요. 안내할 분에게 문자로 보내 주세요.").waitFor();
        return page.evaluate(()=>window.copiedLink);
      };
      const go = async path => {
        console.log(width,path);
        await page.close();
        page = await context.newPage();
        if (loginOnly) page.on("console", msg => { if (msg.type()==="error") console.error(msg.text().slice(0,320)); });
        await page.goto(site+path,{waitUntil:"domcontentloaded", timeout:60000});
        await page.waitForLoadState("networkidle");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),path);
      };
      const click = name => page.getByRole("button",{name,exact:true}).click();
      const fill = (name,value) => page.locator('main [name="'+name+'"]').fill(value);
      const checkReceipt = async (guest,approved=false) => {
        const receipt = page.getByRole("region",{name:approved?"참여 확정":"신청 완료"});
        await receipt.getByText(approved?"참여 확정":"승인 대기",{exact:true}).waitFor();
        await receipt.getByText(approved?"참여 내역":"신청 내역").waitFor();
        assert.equal(await page.getByRole("heading",{name:"2기 참여 신청",exact:true}).count(),0);
        const text = await receipt.innerText();
        for (const value of [payment.name,payment.fee.toLocaleString("ko-KR")+"원 · 입금 확인 완료","테스트1",guest?"회원가입 방법":"참여 확정","토요일 15:00","3월 6일","4월 17일"]) assert.ok(text.includes(value),value);
        assert.equal(await page.locator("main [name=groupId]").count(),0);
        assert.equal(await receipt.getByRole("link",{name:approved?"멤버십 홈으로 이동":"홈으로 돌아가기"}).getAttribute("href"),approved?"/membership":"/");
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      };
      const checkPublicSchedule = async () => {
        user.app_metadata.role="admin";
        await go("/admin/cohorts?tab=cohorts&cohort=2");
        await fill("startDate","2027-03-02");
        await click("일정 저장");
        await page.getByText(/2기 일정을 저장했습니다/).waitFor();
        await page.reload();
        assert.equal(await page.locator("[name=startDate]").inputValue(),"2027-03-02");
        await go("/meeting");
        assert.match(await page.locator("#schedule").innerText(),/2027년 3월 2일.*시작/);
        await page.getByText("일정과 지역은 확정 후 안내해 드려요.").waitFor();
        await go("/admin/cohorts?tab=groups&cohort=2");
        const groupButton = page.getByRole("button",{name:/토요일 오후.*확정/});
        await groupButton.click();
        assert.equal(await page.locator("[name=applicationOpen]").count(),0);
        await fill("venue","서울");
        await fill("week1","2027-03-06T15:00");
        await click("1주차 기준으로 2주 간격 채우기");
        await click("모임 정보 저장");
        await page.getByRole("button",{name:"장소 저장",exact:true}).nth(3).waitFor();
        await page.reload();
        await groupButton.click();
        assert.equal(await page.locator('[name=week7]').inputValue(),"2027-04-17T15:00");
        assert.equal(await page.locator('[name=venue]').inputValue(),"서울");
        delete user.app_metadata.role;
        await context.clearCookies();
        for (const [url,selector] of [["/","#recruitment"],["/meeting","#schedule"]]) {
          await go(url);
          const notice = await page.locator(selector).innerText();
          assert.match(notice,/2027년 3월 2일.*시작/);
          assert.ok(notice.includes("토요일 15:00–18:00 · 서울"),notice);
        }
        console.log(width,"기수 시작일·모임 시간·기본 지역 공개 연동 통과");
      };
      if (!loginOnly) groups[0].meetings = [1,3,5,7].map((week_number,i)=>({week_number,starts_at:new Date(Date.UTC(2027,2,6+14*i,6)).toISOString()}));
      const loginForApplication = async () => {
        await page.waitForURL(site+"/login?next=%2Fmembership%2Fapply%2F2");
        await fill("email",user.email);
        await fill("password","local-fixture-only");
        await page.locator('main form button[type="submit"]').click();
      };
      try {
        if (scheduleOnly) {
          await checkPublicSchedule();
          await context.close();
          continue;
        }
        if (loginOnly) {
          terms = {cohort:"2기",opens:"2026-12-01",closes:"2027-01-02",deadline:"2027-01-01",fee:120000,bank:"예시은행",account:"123456",holder:"예시",refund:"테스트 규정"};
          scheduleReady = true;
          for (const confirmed of [false,true,false]) {
            payment = confirmed ? {cohort:"2기",confirmed_at:new Date().toISOString()} : null;
            await context.clearCookies();
            await go("/membership/apply/2"+(confirmed ? "?returning=1" : ""));
            if (!confirmed) await page.getByRole("link",{name:"기존 회원 로그인"}).click();
            await loginForApplication();
            const destination = "/membership/apply/2";
            await page.waitForURL(site + destination,{timeout:30000});
            const content = confirmed ? page.locator("[name=groupId]").first() : page.getByText(/아직 입금 확인 전이에요/);
            await content.waitFor();
            await page.reload();
            await content.waitFor();
            assert.equal(page.url(),site + destination);
            console.log(width,"로그인 및 새로고침 통과",destination);
          }
          await context.close();
          continue;
        }
        if (approvalOnly) {
          // 입금 확인을 마친 신규·기존 회원의 신청서 제출부터 관리자 승인과 문자 복사까지 확인합니다.
          scheduleReady = true;
          terms = {cohort:"2기",opens:"2026-12-01",closes:"2026-12-20",fee:120000};
          for (const guest of [false,true]) {
            application = null;
            payment = {id:token, source:guest?"신규":"1기",cohort:"2기",payer:"테스트입금",name:guest?"신규회원":"검증 회원",
              fee:120000,requested_at:new Date().toISOString(),confirmed_at:new Date().toISOString(),application_token:guest?crypto.randomUUID():null,note:""};
            missingDetails = false;
            if (guest) await context.clearCookies();
            await go("/membership/apply/2"+(guest?"?payment="+payment.application_token:"?returning=1"));
            await page.locator("[name=groupId]").first().check();
            if (guest) {
              await fill("name",payment.name);
              await fill("email","guest@example.test");
              await fill("birthYear","1990");
              await page.locator("[name=referralSources]").last().check();
            }
            await fill("phone","01012345678");
            await page.locator("[name=privacyConsent]").check();
            await click("가입 신청서 보내기");
            await checkReceipt(guest);
            if (!guest) {
              scheduleReady = false;
              await go("/membership/apply/2");
              await checkReceipt(false);
              await page.reload();
              await checkReceipt(false);
              scheduleReady = true;
            } else {
              await page.reload();
              await page.getByText(/사용할 수 없는 신청서 링크/).waitFor();
            }
            user.app_metadata.role="admin";
            await context.addCookies([cookie]);
            await go("/admin/applications?tab=payments&payment="+token);
            await page.getByText("신청서 보기").click();
            await click("승인하고 모임 확정");
            const path = guest ? "/signup" : "/membership";
            await checkText(path);
            await page.reload();
            await checkText(path);
            await go("/admin/applications?tab=payments&payment="+token);
            await checkText(path);
            delete user.app_metadata.role;
            if (!guest) {
              scheduleReady = false;
              await go("/membership/apply/2");
              await checkReceipt(false,true);
              await page.reload();
              await checkReceipt(false,true);
              await page.getByRole("link",{name:"멤버십 홈으로 이동"}).click();
              await page.waitForURL(site+"/membership");
              scheduleReady = true;
            }
            console.log(width,payment.source,"승인 후 안내 문자 확인 통과");
          }
          await page.close();
          continue;
        }
        user.app_metadata.role="admin";
        await go("/admin/cohorts");
        const setting = key => page.locator('#reapply [name="'+key+'"]').inputValue();
        assert.equal(await setting("fee"),"120,000");
        const feeInput = page.locator("#reapply [name=fee]");
        await feeInput.fill("");
        await feeInput.pressSequentially("120000");
        assert.equal(await setting("fee"),"120,000");
        await feeInput.evaluate(input => input.setSelectionRange(2, 2));
        await feeInput.press("3");
        assert.equal(await setting("fee"),"1,230,000");
        assert.equal(await feeInput.evaluate(input => input.selectionStart),4);
        await feeInput.press("Backspace");
        assert.equal(await setting("fee"),"120,000");
        await feeInput.fill("1,234,567");
        assert.equal(await setting("fee"),"1,234,567");
        assert.equal(await setting("bank"),"카카오뱅크");
        assert.ok(await setting("account") && await setting("holder"));
        assert.match(await setting("refund"),/기수 시작 8일 전까지: 전액 환불/);
        assert.equal(await page.locator("#reapply [name=deadline]").count(),0);
        for (const [key,value] of Object.entries({opens:"2026-12-01",closes:"2027-01-02",fee:"10000",bank:"예시은행",account:"123456",holder:"예시",refund:"테스트 규정"}))
          await page.locator('#reapply [name="'+key+'"]').fill(value);
        assert.equal(await page.locator("#reapply [name=enabled]").count(),0);
        const save = async () => {
          await click("모집 설정 저장");
          await page.getByText("모집 설정을 저장했습니다.").waitFor();
        };
        if (feeOnly) {
          await save();
          assert.equal(terms.fee,10000);
          await page.reload();
          assert.equal(await setting("fee"),"10,000");
          console.log(width,"회비 입력·중간 편집·숫자 저장·재조회 통과");
          await context.close();
          continue;
        }
        await page.locator("#reapply [name=opens]").fill("2026-12-25");
        await save();
        await go("/meeting");
        assert.equal(await page.locator('header button:disabled').filter({hasText:"2기 재참여 안내"}).count(),2);
        await context.clearCookies();
        await go("/interview/apply");
        await page.getByText(/지금은 모집 기간이 아니어서/).waitFor();
        await context.addCookies([cookie]);
        await go("/admin/cohorts");
        await page.locator("#reapply [name=opens]").fill("2026-12-01");
        await save();
        await context.clearCookies();
        await go("/membership/apply/2");
        assert.equal(await page.getByText(/예시은행|123456/).count(),0);
        await page.getByRole("link",{name:"기존 회원 로그인"}).click();
        await loginForApplication();
        await page.getByText(/아직 입금 확인 전이에요/).waitFor();
        assert.equal(page.url(),site+"/membership/apply/2");
        assert.equal(await page.locator("[name=groupId]").count(),0);
        await page.getByRole("link",{name:"2기 초대장 보기"}).click();
        await page.waitForURL(site+"/invitation/2#registration",{timeout:60000});
        await page.getByRole("button",{name:"재참여 신청하기"}).waitFor();
        assert.equal(signup,null);
        assert.equal(await page.getByRole("button",{name:"입금했어요"}).count(),0);
        await context.clearCookies();
        await go("/meeting");
        await page.locator('main a[href="/interview/apply"]').first().click();
        await page.locator(".interview-calendar__header").waitFor();
        assert.doesNotMatch(await page.locator(".interview-apply-note").innerText(),/기존 회원|재참여/);
        await page.locator('[name="slotChoice"]').first().locator("..").click();
        await fill("name","신규 회원");
        await fill("birthYear","1998");
        await fill("phone","01000000000");
        await page.locator("[name=privacyConsent]").check();
        const reserve = page.locator('main form button[type="submit"]');
        const savedClose = terms.closes;
        terms.closes = "2026-12-20";
        await reserve.click();
        await page.getByText(/지금은 인터뷰 예약을 받지 않아요|지금은 모집 기간이 아니어서 예약 가능한 일정이 없습니다/).first().waitFor();
        assert.equal(saved.length,0);
        terms.closes = savedClose;
        await reserve.click();
        await page.getByText("인터뷰 예약을 받았습니다.").waitFor();
        assert.equal(saved.length,1);
        await context.addCookies([cookie]);
        await go("/admin/cohorts");
        assert.equal(await setting("fee"),"10,000");
        const tabs = page.getByRole("navigation",{name:"기수 선택"});
        const choose = async name => {
          await tabs.getByRole("link",{name,exact:true}).click();
          await tabs.locator('[aria-current="page"]').filter({hasText:name}).waitFor();
        };
        await choose("+ 기수 추가");
        assert.equal(await page.locator("[name=applicationOpen]").count(),0);
        await fill("name","3기");
        await fill("startDate","2027-06-01");
        await click("기수 추가");
        await page.getByRole("heading",{name:"READ ME 3기"}).waitFor();
        assert.equal(await setting("account"),"123456");
        assert.equal(await setting("refund"),"테스트 규정");
        assert.equal(await setting("fee"),"");
        for (const [key,value] of Object.entries({opens:"2027-04-01",closes:"2027-05-15",fee:"135000"}))
          await page.locator('#reapply [name="'+key+'"]').fill(value);
        await save();
        await page.reload();
        assert.equal(await setting("fee"),"135,000");
        assert.equal(scheduleRequests.at(-1).p_application_open,true);
        assert.equal(await page.locator("[name=applicationOpen]").count(),0);
        assert.equal(futureTerms.cohort,"3기");
        assert.equal(futureTerms.deadline,futureTerms.closes);
        assert.equal(terms.fee,10000);
        for (const name of ["모임·일정 관리","모임별 명단","기수 관리"]) {
          await page.getByRole("navigation",{name:"기수 관리 메뉴"}).getByRole("link",{name,exact:true}).click();
          await page.getByRole("navigation",{name:"기수 관리 메뉴"}).locator('[aria-current="page"]').filter({hasText:name}).waitFor();
          assert.equal(await tabs.locator('[aria-current="page"]').innerText(),"3기");
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        }
        await choose("2기");
        assert.equal(await setting("fee"),"10,000");
        console.log(width,"기수 추가·모집 설정 분리·탭 이동 통과");
        assert.equal(await setting("refund"),"테스트 규정");
        assert.equal(await setting("account"),"123456");
        delete user.app_metadata.role;
        await go("/interview/apply");
        await page.locator('[name="slotChoice"]').first().locator("..").click();
        assert.equal(page.url(),site+"/interview/apply");
        assert.doesNotMatch(await page.locator(".interview-apply-note").innerText(),/기존 회원|재참여/);
        await page.getByText(/기존 회원은 인터뷰 없이 참여할 수 있어/).waitFor();
        assert.equal(await page.locator("[name=birthYear]").count(),0);
        assert.ok(await page.getByRole("button",{name:"이 일정으로 예약하기"}).isDisabled());
        await go("/membership");
        await page.getByRole("heading", {name:"함께 읽은 다음의 이야기"}).waitFor();
        assert.equal(await page.locator('main a[href="/membership/apply/2"]').count(),0);
        const menuToggle = page.locator('summary[aria-label="주요 메뉴 열기"]');
        if (await menuToggle.isVisible()) await menuToggle.click();
        const invitation = page.locator("header").getByRole("link",{name:"2기 재참여 안내"});
        assert.equal(await invitation.getAttribute("href"),"/invitation/2");
        await invitation.click();
        await page.waitForURL(site+"/invitation/2",{timeout:60000});
        await page.getByRole("heading",{name:"함께할 마음이 드셨다면."}).waitFor();
        const refund = page.locator("#registration details");
        assert.equal(await refund.evaluate(el=>el.open),false);
        await refund.locator("summary").click();
        await refund.getByText("테스트 규정").waitFor();
        await refund.locator("summary").click();
        assert.equal(await page.locator("#registration").getByText(/선정 도서 보기|모임 일정 안내/).count(),0);
        await page.getByRole("link",{name:"참가비 및 입금 안내 ↓"}).click();
        await page.waitForURL(site+"/invitation/2#registration");
        assert.equal(signup,null);
        const signupPhone = page.getByLabel("안내 문자 받을 휴대폰 번호");
        assert.equal(await signupPhone.inputValue(),"010-1234-5678");
        await signupPhone.clear();
        await signupPhone.pressSequentially("01012341234");
        assert.equal(await signupPhone.inputValue(),"010-1234-1234");
        await signupPhone.fill("01012345678");
        assert.equal(await signupPhone.inputValue(),"010-1234-5678");
        await click("재참여 신청하기");
        await page.getByText("재참여 신청을 받았어요.").waitFor();
        await page.reload();
        await page.getByText("재참여 신청을 받았어요.").waitFor();
        user.app_metadata.role="admin";
        await go("/admin/applications?tab=payments&payment="+token);
        await click("입금 대기 1");
        await page.getByText("연락처 010-1234-5678").waitFor();
        assert.equal(await page.getByRole("button",{name:"입금 확인",exact:true}).count(),0);
        await page.getByLabel("문자에 넣을 입금 기한").selectOption("2");
        await click("입금 안내 문자 복사");
        const sms = await page.evaluate(()=>window.copiedLink);
        assert.ok(sms.includes("2026. 12. 24.") && sms.endsWith("/invitation/2#registration"));
        delete user.app_metadata.role;
        await go("/invitation/2");
        await page.getByText("123456",{exact:true}).waitFor();
        await page.getByText("예시은행 · 예금주 예시").waitFor();
        await page.getByText(/재참여 신청 후 2~3일 이내에 입금해 주세요.*문자로/).waitFor();
        terms.closes = terms.deadline = "2026-12-20";
        await go("/meeting");
        await page.locator('header a[href="/invitation/2"]').filter({hasText:"2기 입금 안내"}).first().waitFor({state:"attached"});
        await go("/invitation/2");
        await page.getByText(/모집은 마감됐어요. 이미 재참여.*문자로/).waitFor();
        await page.getByText("123456",{exact:true}).waitFor();
        assert.equal(await page.getByText(/먼저 입금하실 수 있고|입금 확인 요청 마감/).count(),0);
        await click("입금했어요");
        assert.equal(await page.getByRole("checkbox",{name:"이름과 동일"}).count(),0);
        await fill("payer","테스트입금");
        await click("입금 확인 요청하기");
        await page.getByText(/입금 확인을 요청했어요/).waitFor();
        await go("/membership/apply/2");
        await page.getByText(/입금 확인을 요청했어요/).waitFor();
        assert.equal(await page.locator("[name=groupId]").count(),0);
        await go("/membership/reapply");
        assert.equal(page.url(),site+"/invitation/2");
        user.app_metadata.role="admin";
        await go("/admin");
        await page.getByText(/입금 확인 대기 1건/).click();
        const manage = "/admin/applications?tab=payments&payment="+token;
        await go(manage);
        await fill("note","대조 완료");
        await click("메모 저장");
        await page.getByText("메모를 저장했습니다.").waitFor();
        await go(manage);
        assert.equal(await page.locator("textarea[name=note]").inputValue(),"대조 완료");
        assert.equal(await page.getByText("가입 신청서 링크 복사").count(),0);
        await click("입금 확인");
        await page.getByText(/입금을 확인했습니다. 신청서 링크를 복사/).waitFor();
        assert.equal(await copyLink(),site+"/membership/apply/2?returning=1");
        await click("입금 확인 취소");
        await page.getByText(/입금 확인을 취소했습니다/).waitFor();
        assert.equal(await page.getByText("가입 신청서 링크 복사").count(),0);
        await click("입금 확인");
        await page.getByText(/입금을 확인했습니다. 신청서 링크를 복사/).waitFor();
        delete user.app_metadata.role;
        await go("/membership/apply/2");
        await page.getByText(/입금을 확인했어요. 아직 선택할 수 있는 모임/).waitFor();
        await checkPublicSchedule();
        await context.clearCookies();
        await go("/membership/apply/2");
        assert.equal(await page.locator("[name=groupId]").count(),0);
        assert.equal(await page.getByText(/예시은행|123456/).count(),0);
        await context.addCookies([cookie]);
        missingDetails = width < 820;
        await go("/invitation/2");
        await page.getByRole("link",{name:"가입 신청서 작성하기"}).click();
        await page.getByText(/입금을 확인했어요. 참여할 모임을 선택/).waitFor();
        await page.locator("[name=groupId]").first().check();
        const field = key => page.locator("main [name="+key+"]");
        assert.equal(await field("name").inputValue(),"검증 회원");
        assert.equal(await field("email").inputValue(),user.email);
        assert.equal(await field("name").isEditable(),false);
        assert.equal(await field("email").isEditable(),false);
        assert.equal(await field("referralSources").count(),0);
        assert.equal(await field("phone").inputValue(),missingDetails ? "" : "01011112222");
        assert.equal(await field("birthYear").inputValue(),missingDetails ? "" : "1970");
        assert.equal(await field("birthYear").isEditable(),missingDetails);
        if (missingDetails) await fill("birthYear","1970");
        await fill("phone","01012345678");
        await page.locator("[name=privacyConsent]").check();
        await click("가입 신청서 보내기");
        await checkReceipt(false);
        await go("/membership/apply/2");
        await checkReceipt(false);
        user.app_metadata.role="admin";
        await go(manage);
        await click("신청서 제출 1");
        assert.equal(await page.getByRole("button",{name:"참여 확정 0"}).count(),1);
        await page.getByText("신청서 보기").click();
        await click("승인하고 모임 확정");
        await page.getByText(/재참여 승인 완료/).waitFor();
        await checkText("/membership");
        await go(manage);
        await click("신청서 제출 0");
        await page.getByText("해당하는 참여 신청이 없습니다.").waitFor();
        await click("참여 확정 1");
        await page.locator("summary").filter({hasText:"테스트입금"}).waitFor();
        await checkText("/membership");
        delete user.app_metadata.role;
        await go("/membership/apply/2");
        await page.getByText(/참여가 확정됐어요/).waitFor();
        assert.equal(application.status,"approved");
        await go("/membership");
        await page.locator("main").getByText(/2기 참여가 확정됐어요/).waitFor();
        console.log(width,"재참여 설정부터 참여 확정까지 통과");
        signup = application = payment = null;
        await context.clearCookies();
        await go("/invitation/2");
        assert.equal(await page.getByRole("link",{name:"참가비 및 입금 안내 ↓"}).count(),0);
        await click("입금했어요");
        await page.getByText(/모집은 마감됐어요. 초대장/).waitFor();
        await fill("name","신규회원");
        assert.equal(await page.locator("main [name=email]").count(),0);
        const sameName = page.getByRole("checkbox",{name:"이름과 동일"});
        const payer = page.locator("[name=payer]");
        assert.ok(await sameName.isChecked());
        assert.equal(await payer.isEditable(),false);
        assert.equal(await payer.inputValue(),"신규회원");
        await fill("name","신규회원님");
        assert.equal(await payer.inputValue(),"신규회원님");
        await sameName.uncheck();
        assert.ok(await payer.isEditable());
        await fill("payer","입금테스트");
        await fill("name","신규회원님");
        await fill("name","신규회원");
        assert.equal(await payer.inputValue(),"입금테스트");
        await sameName.check();
        assert.equal(await payer.inputValue(),"신규회원");
        assert.equal(await payer.isEditable(),false);
        if (width < 820) await sameName.uncheck();
        const expectedPayer = width < 820 ? "입금테스트" : "신규회원";
        assert.equal(await payer.inputValue(),expectedPayer);
        const consent = page.locator("[name=consent]");
        assert.equal(await consent.isChecked(),false);
        assert.equal(await page.locator("#privacy-details").isVisible(),false);
        await page.locator("#privacy-notice button").click();
        await page.locator("#privacy-details").getByText(/회비 정산과 환불 처리가 끝날 때까지/).waitFor();
        assert.equal(await page.locator("#privacy-details a").getAttribute("href"),"/privacy#payment");
        await page.locator("#privacy-notice button").click();
        await consent.check();
        await click("입금 확인 요청하기");
        await page.getByText(/입금 확인을 요청했어요/).waitFor();
        assert.equal(payment.source,"신규");
        user.app_metadata.role="admin";
        await context.addCookies([cookie]);
        await go("/admin/interviews");
        assert.equal(await page.getByText("2기 가입 신청서 링크 복사").count(),0);
        await page.getByRole("link",{name:"2기 참여 현황로 이동"}).click();
        await page.getByText("신규회원 · 입금자 "+expectedPayer).click();
        assert.equal(await page.getByText("가입 신청서 링크 복사").count(),0);
        await click("입금 확인");
        await page.getByText(/입금을 확인했습니다. 신청서 링크를 복사/).waitFor();
        const first = await copyLink();
        await click("입금 확인 취소");
        await page.getByText(/입금 확인을 취소했습니다/).waitFor();
        await click("입금 확인");
        await page.getByText(/입금을 확인했습니다. 신청서 링크를 복사/).waitFor();
        await go(manage);
        const link = await copyLink();
        assert.notEqual(first,link);
        assert.equal(link,site+"/membership/apply/2?payment="+payment.application_token);
        delete user.app_metadata.role;
        await context.clearCookies();
        await go(first.slice(site.length));
        await page.getByText(/사용할 수 없는 신청서 링크/).waitFor();
        await go(link.slice(site.length));
        assert.equal(await page.locator("[name=referralSources]").count(),10);
        assert.equal(await page.locator("[name=name]").inputValue(),"");
        await page.locator("[name=groupId]").first().check();
        await fill("name","신규회원");
        await fill("email","guest@example.test");
        await fill("birthYear","1990");
        await fill("phone","01012345678");
        await page.locator("[name=referralSources]").last().check();
        await page.locator("[name=privacyConsent]").check();
        await click("가입 신청서 보내기");
        await checkReceipt(true);
        assert.equal(application.email,"guest@example.test");
        user.app_metadata.role="admin";
        await context.addCookies([cookie]);
        await go(manage);
        await click("신청서 제출 1");
        await page.getByText("신청서 보기").click();
        await click("승인하고 모임 확정");
        await checkText("/signup");
        await page.reload();
        await checkText("/signup");
        delete user.app_metadata.role;
        console.log(width,"신규 초대장 입금 신고·확인·신청서 제출 통과");
      } catch (err) { console.error(page.url(),(await page.locator("body").innerText()).slice(0,900)); throw err; }
      await page.close();
      continue;
    }
    await page.goto(site + "/signup");
    const policy = page.locator('main a[href="/privacy#membership"]');
    assert.equal(await policy.getAttribute("target"), "_blank");
    await page.locator('footer a[href="/privacy"]').click();
    await page.waitForURL(site + "/privacy");
    await page.getByRole("heading", { name: "개인정보처리방침", exact: true }).waitFor();
    await page.locator('nav a[href="#membership"]').click();
    assert.match(await page.locator("#membership").innerText(), /탈퇴할 때까지/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.context().addCookies([cookie]);
    post = { id: 1, user_id: user.id, cohort: "1기", display_name: "테스트", created_at: new Date().toISOString() };
    const form = page.locator("main form").filter({ has: page.locator("textarea, input[name=phone]") });
    const field = name => form.locator('[name="' + name + '"]');
    const submit = form.locator('button[type="submit"]');
    const values = () => form.evaluate(el => [...new FormData(el)].filter(([key]) => !key.startsWith("$ACTION")));
    async function checkError(message) {
      const before = await values();
      await submit.click();
      await form.getByText(message).waitFor({ timeout: 10000 });
      assert.deepEqual(await values(), before);
      assert.equal(saved.length, 0);
    }
    for (const path of ["/membership/community/new?category=writing", "/membership/community/1/edit", "/membership/apply/1", "/membership/apply/2", "/interview/apply"]) {
      if (interviewOnly && path !== "/interview/apply") continue;
      saved = [];
      failSave = true;
      if (path.endsWith("/2")) {
        await page.context().addCookies([cookie]);
        await page.goto(site + path);
      } else {
        if (path.endsWith("/apply/1") || path === "/interview/apply") {
          await page.goto("about:blank");
          await page.context().clearCookies();
        }
        if (path === "/interview/apply") {
          await page.goto(site + "/interview");
          await page.locator('main a[href="/interview/apply"]').first().click();
          await page.waitForURL(site + path);
        } else await page.goto(site + path);
      }
      console.log(width, path);
      await form.waitFor({ timeout: 10000 });
      const community = path.includes("/community/");
      const interview = path === "/interview/apply";
      if (community) {
        if (path.endsWith("edit")) {
          await field("category").selectOption("books");
          await field("bookTitle").fill("테스트 도서");
          await field("bookAuthor").fill("테스트 저자");
        } else await field("externalUrl").fill("https://example.test/article");
        await field("content").fill("작성 중인 문장입니다.\n".repeat(200) + path);
        await field("title").fill(" 가 ");
        await checkError(/제목은 2자/);
        await field("title").fill("저장할 제목");
        await checkError(/글을 저장하지 못했습니다/);
      } else {
        if (interview) {
          const year = Number(new Intl.DateTimeFormat("en",{year:"numeric",timeZone:"Asia/Seoul"}).format(new Date()));
          const birth = field("birthYear");
          assert.ok(await submit.isDisabled());
          for (const age of [40,19]) {
            await birth.fill(String(year-age));
            await birth.press("Tab");
            await page.getByRole("dialog").getByRole("button",{name:"확인"}).click();
            assert.ok(await submit.isDisabled());
          }
          await birth.fill(String(year-20));
          assert.ok(await submit.isEnabled());
          await birth.fill(String(year-39));
          await field("slotChoice").last().locator("..").click();
        }
        else {
          await field("groupId").last().check();
          if (path.endsWith("/2")) {
            assert.equal(await field("email").inputValue(), user.email);
            assert.equal(await field("email").isEditable(), false);
          } else await field("email").fill("guest@example.test");
          await field("birthYear").fill("1990");
          const sources = field("referralSources");
          if (path.endsWith("/2")) assert.equal(await sources.count(),0);
          else {
            assert.deepEqual(await sources.evaluateAll(items => items.map(item => item.value)),
              ["인스타그램", "에브리타임", "지인 소개", "교보문고 VORA 블로그", "북카페 블로그", "그믐", "온오프믹스", "젤록", "기타", "응답하지 않음"]);
            assert.equal(await sources.first().evaluate(el => el.checkValidity()), false);
            await sources.first().check();
            await sources.last().check();
            assert.equal(await sources.first().isChecked(), false);
            await sources.first().check();
            assert.equal(await sources.last().isChecked(), false);
            for (const name of ["교보문고 VORA 블로그", "북카페 블로그", "그믐", "온오프믹스", "젤록", "기타"]) {
              await form.getByRole("checkbox", { name, exact: true }).check();
            }
            assert.equal(await field("referralOther").evaluate(el => el.checkValidity()), false);
            await field("referralOther").fill("테스트 경로");
          }
          await field("message").fill("테스트 신청");
        }
        await field("name").fill("테스트");
        await field("phone").fill("123");
        const notice = form.locator("fieldset").filter({ has: page.locator("[name=privacyConsent]") });
        assert.equal(await notice.locator("dl").isVisible(), false);
        await notice.locator("button").click();
        assert.match(await notice.innerText(), /보유 기간/);
        assert.equal(await notice.locator("a").getAttribute("href"), interview ? "/privacy#interview" : "/privacy#application");
        assert.equal(await field("privacyConsent").evaluate(el => el.checkValidity()), false);
        await notice.locator("button").click();
        await field("privacyConsent").check();
        assert.ok(await notice.evaluate(el => el.scrollWidth <= el.clientWidth));
        await checkError(/전화번호를 확인/);
        await field("phone").fill("010-0000-0000");
        if (interview) {
          await form.evaluate(el => el.addEventListener("formdata", e => e.formData.set("birthYear","1970"), {once:true}));
          await submit.click();
          await form.locator('[role="alert"]').filter({hasText:"연 나이"}).waitFor();
          assert.equal(saved.length,0);
        }
        limited = interview ? "interview" : "membership";
        await checkError(interview ? /10분에 3회/ : /10분에 5회/);
        limited = null;
        await checkError(interview ? /시간이 마감/ : /신청서를 저장하지/);
        failSave = "interview_no_show_restricted";
        await checkError(/무단 불참일로부터/);
        if (interview) {
          failSave = "already_applied";
          await checkError(/예약 변경·취소/);
          await field("slotChoice").first().locator("..").click();
        }
      }
      failSave = false;
      await submit.click();
      if (community) {
        await page.waitForURL(site + "/membership/community/1");
        await page.reload();
        assert.ok((await page.locator("article").innerText()).includes(path));
      } else if (interview) {
        await page.getByText("인터뷰 예약을 받았습니다.").waitFor();
        assert.equal(saved[0].p_slot_id, 1);
        assert.deepEqual(Object.keys(saved[0]).sort(), ["p_name","p_phone","p_slot_id"]);
        await page.getByRole("link", { name: "예약 변경·취소", exact: true }).click();
        for (let i=0; i<4; i++) {
          await page.locator('input[name="slotChoice"]:enabled').first().locator("..").click();
          await page.getByRole("button", { name: "선택한 일정으로 변경" }).click();
          await page.getByText("인터뷰 일정을 변경했어요.").waitFor();
          assert.equal(booking.slot_id, i%2 === 0 ? 2 : 1);
          await page.reload();
        }
        await page.locator('[name="confirmCancellation"]').check();
        await page.getByRole("button", { name: "예약 취소하기" }).click();
        await page.getByText("취소된 예약이에요.").waitFor();
        await page.reload();
        await page.getByText("취소된 예약이에요.").waitFor();
        assert.equal(quotaKeys.size, 1);
        assert.deepEqual(notifications, ["interview.confirmed", ...Array(4).fill("interview.rescheduled")]);
        console.log(width, "예약·변경 합산 5회 후 발송 없이 취소 및 재조회 통과");
      } else {
        await page.getByText("가입 신청서 제출이 완료됐어요.").waitFor();
        assert.equal(await field("email").inputValue(), "");
        assert.equal(saved[0].p_group_id, groups[1].id);
        if (!path.endsWith("/2")) {
          assert.equal(saved[0].p_referral_other, "테스트 경로");
          assert.deepEqual(saved[0].p_referral_sources, ["인스타그램", "교보문고 VORA 블로그", "북카페 블로그", "그믐", "온오프믹스", "젤록", "기타"]);
        }
        else assert.equal(saved[0].p_referral_sources, null);
        assert.equal(saved[0].p_cohort, path.at(-1) + "기");
        if (path.endsWith("/2")) application = { id: 2, status: "pending", cohort: "2기", active_cohort: "1기", returning_member: true,
          name: saved[0].p_name, email: saved[0].p_email, group_id: saved[0].p_group_id, created_at: new Date().toISOString() };
      }
      assert.equal(saved.length, 1);
    }
    if (interviewOnly) {
      await context.close();
      continue;
    }
    await page.context().addCookies([cookie]);
    deleted = false;
    deleteRequests = 0;
    failSave = true;
    const talk = site + "/membership/talk";
    reflectionAnswer = null;
    await page.goto(talk);
    await page.locator('#cohort-1 a[href="/membership/talk/1/8"]').click();
    const last = page.getByRole("link", { name: /두 달 전의 나, 지금의 나/ });
    await last.waitFor();
    assert.match(await last.innerText(), /처음 독서모임에 참여하기 전의 나/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await last.click();
    await page.getByRole("heading", { name: /사소한 변화도 좋습니다/ }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole("textbox").fill("상대의 말을 더 기다리게 됐어요.");
    await page.getByRole("button", { name: "보내기", exact: true }).click();
    const reflectionText = page.getByText("상대의 말을 더 기다리게 됐어요.", { exact: true });
    await reflectionText.waitFor();
    await page.reload();
    await reflectionText.waitFor();
    console.log(width, "8주차 네 번째 질문 열기·저장·재조회 통과");
    const overdue = "작성 기한이 지났지만 지금도 작성할 수 있어요.";
    async function checkNotice(week, text) {
      await page.goto(talk);
      const link = page.locator('#cohort-1 a[href="/membership/talk/1/' + week + '"]');
      await link.locator("..").getByText(text, { exact: true }).waitFor({timeout:7000});
      await link.click();
      await page.locator("main header").getByText(text, { exact: true }).waitFor({timeout:7000});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await checkNotice(1, "✓ 작성 완료");
    await checkNotice(2, "오늘 밤 11:59까지 작성해 주세요.");
    await checkNotice(3, /1월 1일 .*밤 11:59까지 작성해 주세요/);
    const room = site + "/membership/talk/1/1?question=1";
    const button = name => page.getByRole("button", { name, exact: true });
    const dialog = page.getByRole("dialog");
    await page.goto(room);
    await page.getByText("동료의 글").waitFor();
    await button("수정").click();
    await field("content").fill("");
    await button("답변 삭제하기").click();
    await dialog.getByText(/동료 답변도 다시 잠겨요/).waitFor();
    assert.ok(await dialog.getByText("취소").evaluate(el => el === document.activeElement));
    await page.keyboard.press("Escape");
    await button("답변 삭제하기").click();
    await dialog.getByText("취소").click();
    assert.equal(await field("content").inputValue(), "");
    await button("취소").click();
    await page.getByText("내 기존 답변").waitFor();
    assert.equal(deleteRequests, 0);
    await button("수정").click();
    await field("content").fill("  ");
    await button("답변 삭제하기").click();
    await button("삭제").click();
    await page.getByText(/답변을 삭제하지 못했습니다/).waitFor();
    assert.equal(deleteRequests, 1);
    failSave = false;
    await button("답변 삭제하기").click();
    await button("삭제").click();
    await button("보내기").waitFor();
    await page.reload();
    await page.getByText(/동료 1명이 답했어요/).waitFor();
    assert.equal(await page.getByText("동료의 글").count(), 0);
    assert.equal(deleteRequests, 2);
    await checkNotice(1, overdue);
    console.log(width,"목록·상세 작성 기한 및 답변 삭제 후 안내 갱신 통과");
    user.app_metadata.role = "admin";
    await page.goto(room + "&preview=1");
    await field("content").fill("예시 내용");
    await button("보내기").click();
    await button("수정").click();
    await field("content").fill("수정한 예시");
    await button("저장").click();
    await page.getByText("수정한 예시").waitFor();
    await button("수정").click();
    await field("content").fill("");
    await button("답변 삭제하기").click();
    await dialog.getByText("예시 답변을 삭제할까요?").waitFor();
    await button("삭제").click();
    await button("보내기").waitFor();
    assert.equal(deleteRequests, 2);
    delete user.app_metadata.role;
    console.log(width, "답변 삭제 취소·실패·재시도·동료 답변 잠김·예시 삭제 통과");
    user.app_metadata.role = "admin";
    await page.goto(site + "/admin/interviews");
    async function expandPast() {
      const summary = page.getByText(/지난 인터뷰 1건 보기/);
      await summary.waitFor();
      if (!await summary.evaluate(el => el.closest("details").open)) await summary.press("Enter");
    }
    for (const label of ["무단 불참 표시", "불참 표시 해제"]) {
      await expandPast();
      page.once("dialog", d => d.accept());
      await button(label).click();
      await page.locator('main input[name="mode"][value="' + (label === "무단 불참 표시" ? "clear" : "mark") + '"]').waitFor({ state: "attached" });
      await page.reload({ waitUntil: "networkidle" });
      assert.equal(noShow, label === "무단 불참 표시");
    }
    await expandPast();
    await button("무단 불참 표시").waitFor();
    console.log(width, "기존 회원 인터뷰 생략·계정 이메일·무단 불참 표시와 해제 통과");
    const day = n => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(Date.now() + n * 86400000);
    schedules = [{ name: "1기", starts_at: day(-10) + "T00:00:00+09:00", ends_at: null, application_open: true, member_count: 3 }];
    scheduleRequests = [];
    await page.goto(site + "/admin/cohorts?tab=cohorts");
    const card = label => page.locator("form").filter({ has: page.getByRole("heading", { name: label, exact: true }) });
    const add = card("새 기수 추가");
    const current = card("READ ME 1기");
    const start = current.locator('[name=startDate]');
    const end = current.locator('[name=endDate]');
    assert.equal(await page.locator('[name=applicationOpen]').count(),0);
    const save = current.getByRole("button", { name: "일정 저장" });
    await add.locator('[name=name]').fill("1기");
    await add.locator('[name=startDate]').fill(day(10));
    await button("기수 추가").click();
    await add.getByText(/이미 등록된 1기/).waitFor();
    assert.equal(await add.locator('[name=startDate]').inputValue(), day(10));
    await add.locator('[name=name]').fill("2기");
    await button("기수 추가").click();
    await card("READ ME 2기").waitFor();
    await page.reload();
    assert.equal(await card("READ ME 2기").locator('[name=startDate]').inputValue(), day(10));
    await page.getByRole("navigation",{name:"기수 선택"}).getByRole("link",{name:"1기",exact:true}).click();
    assert.equal(await start.inputValue(), day(-10));
    const confirmSave = async (pattern, accept = false) => {
      let message;
      page.once("dialog", d => { message = d.message(); return accept ? d.accept() : d.dismiss(); });
      await save.click();
      assert.match(message, pattern);
    };
    await end.fill(day(-1));
    await confirmSave(/저장 즉시/);
    await end.fill(day(0));
    await confirmSave(/오늘이 끝나면/);
    await end.fill(day(7));
    await start.fill(day(-9));
    await confirmSave(/이미 시작한 기수/);
    await start.fill(day(-10));
    assert.equal(scheduleRequests.length, 2);
    await save.click();
    await current.getByText(/1기 일정을 저장했습니다/).waitFor();
    assert.equal(scheduleRequests.at(-1).p_confirmed, false);
    await page.reload();
    assert.equal(await end.inputValue(), day(7));
    assert.equal(scheduleRequests.at(-1).p_application_open,true);
    await end.fill(day(0));
    await confirmSave(/오늘이 끝나면[\s\S]*유입 경로/, true);
    await current.getByText(/1기 일정을 저장했습니다/).waitFor();
    assert.equal(scheduleRequests.at(-1).p_confirmed, true);
    await page.reload();
    assert.equal(await end.inputValue(), day(0));
    assert.equal(await current.locator("[name=applicationOpen]").count(),0);
    assert.equal(scheduleRequests.length, 4);
    schedules = [];
    console.log(width, "기수 중복 추가 차단·일정 변경 확인 및 취소·미래 일정 바로 저장·재조회 통과");
    guideGroup = null;
    await page.goto(site + "/admin/applications");
    await page.locator("main select").selectOption("2기");
    await page.locator("main summary").filter({ hasNotText: "유입 경로 통계" }).click();
    await page.getByText(/기존 회원 이메일 · 인터뷰 생략/).waitFor();
    const approve = button("승인하고 모임 확정");
    page.once("dialog", d => d.dismiss());
    await approve.click();
    assert.equal(application.status, "pending");
    page.once("dialog", d => d.accept());
    await approve.click();
    await page.getByText("승인 대기 중인 신청이 없습니다.").waitFor();
    await page.reload();
    await page.locator("main select").selectOption("2기");
    await page.getByRole("button", { name: "완료 1건" }).click();
    await page.locator("main summary").filter({ hasNotText: "유입 경로 통계" }).click();
    await page.getByText(/재참여 승인 완료/).waitFor();
    await page.goto(site + "/admin/cohorts?tab=roster");
    await page.getByText(/1기 → 2기 토요일/).waitFor();
    await page.goto(site + "/admin/roles?tab=active");
    await page.locator('input[name="groups"]').last().check();
    page.once("dialog", d => d.accept());
    await button("담당 모임 저장").click();
    await page.getByText(/2기 · 토요일 담당 예정/).waitFor();
    await page.reload();
    assert.ok(await page.locator('input[name="groups"]').first().isChecked());
    await page.getByText(/2기 · 토요일 담당 예정/).waitFor();
    delete user.app_metadata.role;
    await page.goto(site + "/membership");
    await page.getByText(/2기 참여가 확정됐어요/).waitFor();
    await page.goto(room);
    await button("보내기").waitFor();
    user.app_metadata.role = "admin";
    await page.goto(site + "/admin/cohorts?tab=roster");
    page.once("dialog", d => d.accept());
    await button("전환 예약 취소").click();
    await button("전환 예약 취소").waitFor({ state: "detached" });
    await page.reload();
    assert.equal(await button("전환 예약 취소").count(), 0);
    assert.equal(application.status, "pending");
    delete user.app_metadata.role;
    console.log(width, "다음 기수 신청·예약·명단·가이드 배정·현재 대화방 유지 통과");
    user.app_metadata.role="admin";
    const applications=async()=>{
      await page.goto(site+"/admin/applications",{waitUntil:"networkidle"});
      await page.locator("main select").selectOption("2기");
    };
    const openCard=()=>page.locator("main summary").filter({hasText:application.name}).click();
    const decide=async(label,accept)=>{
      page.once("dialog",d=>accept ? d.accept() : d.dismiss());
      await button(label).click({timeout:5000});
    };
    await applications();
    const search=page.getByRole("searchbox",{name:"이름 검색"});
    await search.fill("없는 이름");
    await page.getByText("이 탭에 일치하는 이름이 없습니다.").waitFor({timeout:5000});
    await search.fill(application.name.slice(-1));
    await openCard();
    await decide("거절",false);
    assert.equal(application.status,"pending");
    await decide("거절",true);
    await button("완료 1건").click();
    await openCard();
    await decide(application.name+" 신청 보관",false);
    assert.ok(!application.archived_at);
    await decide(application.name+" 신청 보관",true);
    await button("보관함 1건").waitFor();
    await applications();
    await button("보관함 1건").click();
    await openCard();
    await button(application.name+" 신청 복원").click();
    await button("완료 1건").waitFor();
    await applications();
    await button("완료 1건").click();
    await openCard();
    await page.getByText("거절",{exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    resources=groups.map((g,i)=>({id:g.id,title:i?"배경음악 · 테스트곡":"예시 발제문",url:"https://example.test/"+i}));
    await page.goto(site+"/guide/resources",{waitUntil:"networkidle"});
    await decide("예시 발제문 링크 삭제",false);
    assert.equal(resources.length,2);
    await decide("예시 발제문 링크 삭제",true);
    await button("예시 발제문 링크 삭제").waitFor({state:"detached"});
    await page.reload({waitUntil:"networkidle"});
    assert.equal(resources.length,1);
    assert.equal(await button("예시 발제문 링크 삭제").count(),0);
    assert.ok(await button("배경음악 · 테스트곡 링크 삭제").isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    delete user.app_metadata.role;
    await page.reload({waitUntil:"networkidle"});
    await page.getByText("테스트곡",{exact:true}).waitFor();
    assert.equal(await button("배경음악 · 테스트곡 링크 삭제").count(),0);
    console.log(width,"이름 검색·거절·보관·복원·자료 삭제·가이드 권한 통과");
    await page.close();
  }
  if (!reapply) console.log("오류 후 입력 유지 및 재제출 통과");
} finally {
  await browser?.close();
  next?.kill();
  api.close();
}
