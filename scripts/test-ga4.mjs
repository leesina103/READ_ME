// 3000번 로컬 서버와 Chrome 준비 후 node scripts/test-ga4.mjs --tag
// --tag는 실제 Google 태그를 불러온다. 통계 요청은 브라우저 안에서만 검사한다.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("./server-monitor/package.json", import.meta.url))("playwright");
const site = "https://read-me-two-black.vercel.app";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ baseURL: site, viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(60000);
  await page.routeWebSocket("**/*", socket => socket.close());
  const events = [];
  const liveTag = process.argv.includes("--tag");
  const hits = [];
  let scripts = 0, attempts = 0;
  // 공개 호스트는 로컬 서버로만 연결한다. 예약 저장과 통계 전송은 모두 가로챈다.
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === site) {
      if (request.method() === "GET") {
        const response = await route.fetch({ url: "http://localhost:3000" + url.pathname + url.search, maxRedirects: 0, timeout: 60000 });
        return route.fulfill({ response });
      }
      if (url.pathname === "/interview/apply" && request.headers()["next-action"]) {
        const result = ++attempts === 1 ? { status: "error", message: "예약 실패 확인" }
          : { status: "success", message: "예약 성공", startsAt: "2027-01-02T09:00:00Z", managementPath: "/interview/apply/manage/private-token" };
        return route.fulfill({ contentType: "text/x-component", body: '0:' + JSON.stringify({ a: result, f: [] }) + '\n' });
      }
    }
    if (url.hostname === "www.googletagmanager.com" && url.pathname === "/gtag/js") {
      scripts++;
      if (liveTag) {
        const script = await fetch("https://www.googletagmanager.com/gtag/js?id=G-QTJ57HZ377");
        assert.ok(script.ok);
        return route.fulfill({ contentType: "text/javascript", body: await script.text() + ";window.loadedForTest=true;" });
      }
      return route.fulfill({ contentType: "text/javascript", body: "window.loadedForTest = true" });
    }
    if (url.pathname.endsWith("/collect")) {
      hits.push([url.search, request.postData(), request.headers().referer].join(" "));
      return route.fulfill({ status: 204 });
    }
    return route.abort();
  });
  const consent = name => page.getByRole("button", { name, exact: true });
  const commands = () => page.locator('iframe[title="방문 통계"]').evaluate(frame =>
    frame.contentWindow.dataLayer.filter(args => args.length).map(args => Array.from(args)));
  await page.goto("/?email=private-token");
  await consent("거절").waitFor();
  assert.equal(scripts, 0);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await consent("거절").click();
  await page.reload();
  await consent("방문 분석 설정").click();
  assert.equal(scripts, 0);
  await page.goto("/meeting?utm_source=instagram&utm_medium=social&utm_campaign=cohort2&utm_content=post3&name=private-token");
  await consent("방문 분석 설정").click();
  await consent("동의").click();
  await page.waitForFunction(() => document.querySelector('iframe[title="방문 통계"]')?.contentWindow.loadedForTest);
  const initial = await commands();
  const config = initial.find(c => c[0] === "config");
  assert.equal(config[1], "G-QTJ57HZ377");
  assert.equal(config[2].campaign_source, "instagram");
  assert.equal(config[2].campaign_content, "post3");
  assert.equal(config[2].send_page_view, false);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.locator('a[href="/interview/apply"]:visible').first().click();
  await page.waitForURL(site + "/interview/apply");
  await page.locator('input[name="name"]').fill("가상테스트");
  await page.locator('input[name="phone"]').fill("01000000000");
  await page.locator('input[name="privacyConsent"]').check();
  await page.locator(".interview-apply-submit").click();
  await page.getByText("예약 실패 확인").waitFor();
  assert(!(await commands()).some(c => c[1] === "generate_lead"));
  await page.locator(".interview-apply-submit").click();
  await page.locator(".interview-apply-success").waitFor();
  await page.waitForFunction(() => document.querySelector('iframe[title="방문 통계"]').contentWindow.dataLayer.some(c => c[1] === "generate_lead"));
  events.push(...(await commands()).filter(c => c[0] === "event"));
  assert.deepEqual(events.map(e => e[1]), ["page_view", "interview_apply_click", "page_view", "generate_lead"]);
  assert.doesNotMatch(JSON.stringify([initial, events]), /private-token|가상테스트|01000000000|\?utm/);
  assert.equal(scripts, 1);
  if (liveTag) {
    for (let i = 0; i < 50 && !hits.some(hit => hit.includes("generate_lead")); i++) await page.waitForTimeout(100);
    const payload = decodeURIComponent(hits.join("\n"));
    assert.doesNotMatch(payload, /private-token|가상테스트|01000000000|\?utm|visit-frame\.html/);
    assert.equal(payload.match(/en=page_view/g)?.length, 2);
    assert.equal(payload.match(/en=generate_lead/g)?.length, 1);
    assert.ok(payload.includes("dl=" + site + "/interview/apply"));
    assert.ok(payload.includes("dl=" + site + "/meeting"));
    for (const event of events) assert.ok(payload.includes("en=" + event[1]), event[1]);
    assert.match(payload, /instagram/);
    console.log("Google 태그 전송 전 검사 통과", hits.length);
  }
  await page.locator('a[href="/privacy"]').first().click();
  await page.waitForURL(site + "/privacy");
  await page.locator('iframe[title="방문 통계"]').waitFor({ state: "detached" });
  for (const path of ["/login", "/interview/apply/manage/private-token", "/admin"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    assert.equal(scripts, 1);
  }
  await page.goto("/");
  await page.waitForFunction(() => document.querySelector('iframe[title="방문 통계"]')?.contentWindow.loadedForTest);
  await consent("방문 분석 설정").click();
  await consent("거절").click();
  await page.reload({ waitUntil: "networkidle" });
  assert(!(await page.context().cookies()).some(cookie => cookie.name.startsWith("readme_ga")));
  assert.equal(scripts, 2);
  console.log("동의·거절·철회, 유입, 조회·클릭·예약 실패와 성공, 보호 경로 제외 검증 통과");
} finally {
  await browser.close();
}
