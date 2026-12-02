// 로컬 서버와 운영 모니터용 회원 계정에서 실행합니다. 신청서를 제출하지 않습니다.
// node --env-file=.env.monitor.local scripts/test-guide-nickname-pages.mjs <playwright/index.mjs> <신청서 URL> <금요일 가이드> <토요일 가이드> <활동 제목> <활동 가이드>
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const [modulePath, applicationUrl, friday, saturday, title, host] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(modulePath).href);
const browser = await chromium.launch({ channel: "chrome" });
const base = new URL(applicationUrl).origin;
try {
  const page = await browser.newPage();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(applicationUrl);
    for (const [day, guide] of [["금요일", friday], ["토요일", saturday]]) {
      const option = page.getByRole("radio", { name: new RegExp(day + ".*가이드 " + guide) });
      await option.check();
      assert(await option.isChecked());
    }
  }
  await page.goto(base + "/login?next=%2Fmembership%2Factivities");
  await page.locator("[name=email]").fill(process.env.MONITOR_TEST_EMAIL);
  await page.locator("[name=password]").fill(process.env.MONITOR_TEST_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(url => url.pathname === "/membership/activities");
  await page.goto(base + "/membership/activities?tab=gatherings");
  const card = page.locator("a.activity-card-link").filter({ hasText: title });
  if (!(await card.isVisible())) await page.getByText(/지난 모임·취소된 모임/).click();
  assert((await card.innerText()).includes("가이드 " + host));
  await card.click();
  await page.waitForURL(url => /^\/membership\/activities\/[\w-]+$/.test(url.pathname));
  await page.reload();
  assert.equal(await page.locator("dt", { hasText: /^가이드$/ }).locator("+ dd").innerText(), host);
  console.log("신청서 데스크톱·모바일 일정 선택 및 회원 활동 목록·상세 닉네임 확인");
} finally {
  await browser.close();
}
