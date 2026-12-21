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
let application, guideGroup, noShow = false, resources = [];
const answer = { question_number: 1, user_id: user.id, display_name: "테스트", content: "내 기존 답변", updated_at: new Date().toISOString() };
const api = createServer(async (req, res) => {
  const path = req.url.split("?")[0].split("/").at(-1);
  res.setHeader("Content-Type", "application/json");
  const send = value => res.end(JSON.stringify(value));
  if (["book_interview_with_management","submit_membership_application_with_referral","submit_membership_application","manage_interview_booking","take_application_quota"].includes(path)) {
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
    case "community_posts": return send([post]);
    case "membership_group_options": return send(groups);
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
      application.scheduled = review.p_decision === "approved" && review.p_application_id === application.id;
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
    case "submit_membership_application":
    case "submit_membership_application_with_referral":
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
      if (path.startsWith("submit_membership_application")) {
        assert.equal(path, data.p_cohort === "1기" ? "submit_membership_application" : "submit_membership_application_with_referral");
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
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + api.address().port,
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
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const session = { access_token: "test", refresh_token: "test", expires_at: Math.floor(Date.now()/1000) + 3600, user };
    notifications = [];
    quotaKeys = new Set();
    application = null;
    user.email = "member@example.test";
    const cookie = { name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: site };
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
      saved = [];
      failSave = true;
      if (path.endsWith("/2")) {
        await page.context().addCookies([cookie]);
        await page.goto(site + "/interview/apply");
        await page.waitForURL(site + "/membership");
        await page.getByRole("link", { name: "2기 재참여 신청" }).click();
        await page.waitForURL(site + path);
      } else {
        if (path.endsWith("/apply/1") || path === "/interview/apply") {
          await page.goto("about:blank");
          await page.context().clearCookies();
        }
        await page.goto(site + path);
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
        if (interview) await field("slotChoice").last().locator("..").click();
        else {
          await field("groupId").last().check();
          if (path.endsWith("/2")) {
            assert.equal(await field("email").inputValue(), user.email);
            assert.equal(await field("email").isEditable(), false);
          } else await field("email").fill("guest@example.test");
          await field("birthYear").fill("1990");
          const sources = field("referralSources");
          assert.deepEqual(await sources.evaluateAll(items => items.map(item => item.value)),
            ["인스타그램", "에브리타임", "지인 소개", "교보문고 VORA 블로그", "북카페 블로그", "그믐", "온오프믹스", "젤록", "기타", "응답하지 않음"]);
          assert.equal(await sources.first().evaluate(el => el.checkValidity()), false);
          await sources.first().check();
          await sources.last().check();
          assert.equal(await sources.first().isChecked(), false);
          if (path.endsWith("/2")) {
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
        if (path.endsWith("/2")) {
          assert.equal(saved[0].p_referral_other, "테스트 경로");
          assert.deepEqual(saved[0].p_referral_sources, ["인스타그램", "교보문고 VORA 블로그", "북카페 블로그", "그믐", "온오프믹스", "젤록", "기타"]);
        }
        else assert.equal("p_referral_sources" in saved[0], false);
        assert.equal(saved[0].p_cohort, path.at(-1) + "기");
        if (path.endsWith("/2")) application = { id: 2, status: "pending", cohort: "2기", active_cohort: "1기", returning_member: true,
          name: saved[0].p_name, email: saved[0].p_email, group_id: saved[0].p_group_id, created_at: new Date().toISOString() };
      }
      assert.equal(saved.length, 1);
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
    const open = current.locator('[name=applicationOpen]');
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
    assert.equal(await start.inputValue(), day(-10));
    assert.equal(await card("READ ME 2기").locator('[name=startDate]').inputValue(), day(10));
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
    await open.uncheck();
    await confirmSave(/접수를 닫습니다/);
    assert.equal(scheduleRequests.length, 2);
    await open.check();
    await save.click();
    await current.getByText(/1기 일정을 저장했습니다/).waitFor();
    assert.equal(scheduleRequests.at(-1).p_confirmed, false);
    await page.reload();
    assert.equal(await end.inputValue(), day(7));
    assert.ok(await open.isChecked());
    await end.fill(day(0));
    await open.uncheck();
    await confirmSave(/오늘이 끝나면[\s\S]*접수를 닫습니다/, true);
    await current.getByText(/1기 일정을 저장했습니다/).waitFor();
    assert.equal(scheduleRequests.at(-1).p_confirmed, true);
    await page.reload();
    assert.equal(await end.inputValue(), day(0));
    assert.equal(await open.isChecked(), false);
    await open.check();
    await confirmSave(/접수를 엽니다/);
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
  console.log("오류 후 입력 유지 및 재제출 통과");
} finally {
  await browser?.close();
  next?.kill();
  api.close();
}
