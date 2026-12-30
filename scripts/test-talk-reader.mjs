// 3000번 포트가 비어 있는 상태에서 node scripts/test-talk-reader.mjs 실행
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";

const { chromium } = createRequire(new URL("./server-monitor/package.json", import.meta.url))("playwright");
const base = "http://127.0.0.1:3000";
const opens_at = "2025-01-01T00:00:00Z";
const peer = { question_number: 1, user_id: "peer", display_name: "동료", content: "동료의 테스트 답변", updated_at: opens_at };
const api = createServer((req, res) => {
  const role = req.headers.authorization?.split(" ")[1];
  const name = new URL(req.url, base).pathname.split("/").at(-1);
  const rows = {
    user: { id: role, app_metadata: { role }, user_metadata: {} },
    profiles: [{ display_name: "테스트", cohort: "1기", onboarding_completed_at: opens_at }],
    has_active_membership: true,
    membership_staff_context: { role, cohorts: role === "member" ? [] : ["1기"] },
    member_cohorts: [{ cohort: "1기" }],
    cohorts: [{ starts_at: opens_at, ends_at: null }],
    my_talk_schedule: [{ week_number: 2, opens_at }],
    talk_followup_questions: [2,3,4].map(question_number => ({ question_number, prompt: "추가 질문" })),
    // 가이드에게도 행을 반환해 참여 기수에서 화면이 답변을 가리는지 확인한다.
    talk_question_answers: role === "member" ? [] : [peer],
    talk_question_peer_count: 1
  };
  const value = rows[name] ?? [];
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(req.headers.accept?.includes("vnd.pgrst.object") ? value[0] : value));
});
api.listen(0, "127.0.0.1");
await once(api, "listening");
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:" + api.address().port;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture";
const { default: next } = await import("next");
const app = next({ dev: true, hostname: "127.0.0.1", port: 3000 });
const server = createServer(app.getRequestHandler());
let browser;
try {
  await app.prepare();
  server.listen(3000, "127.0.0.1");
  await once(server, "listening");
  browser = await chromium.launch({ channel: "chrome" });
  for (const role of ["admin", "member", "guide"]) {
    const page = await browser.newPage();
    const session = { access_token: role, refresh_token: "fixture", expires_at: Math.floor(Date.now()/1000)+3600, user: { id: role } };
    await page.context().addCookies([{ url: base, name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url") }]);
    for (const width of [390, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      const room = base + "/membership/talk/1/2";
      await page.goto(room);
      const first = page.getByRole("region", { name: "주차별 질문" }).getByRole("link").first();
      assert.match(await first.innerText(), /미작성/);
      assert.equal((await first.innerText()).includes("동료 답변 1개"), role === "admin");
      await first.click();
      await page.waitForURL(room + "?question=1");
      await page.getByRole("textbox").waitFor();
      assert.equal(await page.getByText(peer.content).count(), role === "admin" ? 1 : 0);
      assert.equal(await page.getByLabel("잠김").count(), role === "admin" ? 0 : 1);
      if (role === "admin") {
        await page.goto(room + "?question=1&preview=1");
        await page.getByText("예시 초기화").waitFor();
        assert.equal(await page.getByText(peer.content).count(), 0);
      }
      console.log(role, width, "통과");
    }
    await page.close();
  }
  assert.equal(browser.contexts().length, 0);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.close();
  await Promise.race([app.close(), new Promise(resolve => setTimeout(resolve, 2000))]);
  api.close();
}
process.exit(process.exitCode ?? 0);
