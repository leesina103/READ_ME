// 로컬 개발 서버 실행 후 node scripts/test-privacy-preview.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("./server-monitor/package.json", import.meta.url))("playwright");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ baseURL: "http://localhost:3000" });
  const writes = [];
  page.on("request", req => { if (req.method() === "POST") writes.push(req.url()); });
  for (const path of ["/interview/apply", "/membership/apply/1", "/signup"]) {
    const signup = path === "/signup";
    await page.goto(signup ? path : path + "?preview=1#privacy-notice");
    if (!signup) {
      await page.getByText(/로컬 미리보기/).waitFor();
      const toggle = page.locator("#privacy-notice button");
      assert.equal(await page.locator("#privacy-details").isVisible(), false);
      await toggle.click();
      assert.ok(await page.locator("#privacy-details").isVisible());
      await page.locator("[name=privacyConsent]").check();
      if (path.includes("membership")) await page.locator("[name=groupId]").check();
      assert.ok(await page.locator("main button[type=submit]").isDisabled());
      assert.equal(await page.locator("main form").getAttribute("action"), null);
    }
    for (const width of [1280, 430, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 850 });
      await page.evaluate(() => document.fonts.ready);
      const link = page.locator('main a[href^="/privacy#"]');
      if (signup) {
        assert.ok(!await page.locator("main").innerText().then(text => text.includes("탈퇴할 때까지")));
        assert.ok(await link.isVisible());
        assert.ok(await link.evaluate(el => {
          const card = el.closest("main > div");
          const rect = el.getBoundingClientRect();
          return card.lastElementChild.contains(el) && Math.abs(rect.left + rect.width / 2 - innerWidth / 2) < 1;
        }));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        continue;
      }
      assert.ok(await link.evaluate(el => {
        const line = document.createRange();
        line.selectNodeContents(el.parentElement.firstChild);
        return el.getBoundingClientRect().top >= line.getBoundingClientRect().bottom &&
          el.getBoundingClientRect().right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
      }), path + " " + width);
      const toggle = page.locator("#privacy-notice button");
      await toggle.click();
      const aligned = await page.locator("#privacy-notice").evaluate(el => {
        const rect = selector => el.querySelector(selector).getBoundingClientRect();
        const center = box => box.top + box.height / 2;
        const label = rect("label span"), link = rect("button span");
        return Math.abs(center(rect("input")) - center(label)) <= 1 &&
          Math.abs(center(rect("button svg")) - center(link)) <= 1 &&
          (link.top >= label.bottom ? Math.abs(link.left - label.left) <= 1 : Math.abs(center(link) - center(label)) <= 1);
      });
      assert.ok(aligned, path + " 정렬 " + width);
      assert.ok(await page.locator("[name=privacyConsent]").isChecked());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await toggle.click();
    }
    console.log(path, "줄바꿈·화면 폭 확인");
  }
  assert.deepEqual(writes, []);
} finally { await browser.close(); }
