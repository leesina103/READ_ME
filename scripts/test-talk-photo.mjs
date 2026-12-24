// 개발 서버 실행 후 node scripts/test-talk-photo.mjs (Chrome, scripts/server-monitor의 Playwright 필요)
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(new URL("./server-monitor/package.json", import.meta.url))("playwright");
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const mobile of [true, false]) {
    const page = await browser.newPage({ isMobile: mobile, hasTouch: mobile,
      viewport: mobile ? { width: 375, height: 667 } : { width: 1440, height: 900 } });
    for (const path of ["/", "/meeting", "/invitation/1", "/invitation/2?preview=1"]) {
      await page.goto("http://localhost:3000" + path);
      await page.evaluate(() => document.fonts.ready);
      const photos = page.getByRole("button", { name: /크게 보기/ });
      assert.equal(await photos.count(), 2);
      for (const [index, photo] of (await photos.all()).entries()) {
        await photo.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
        const image = photo.locator("img");
        await image.evaluate(img => img.decode());
        const width = await image.evaluate(img => Math.min(img.width, img.height * img.naturalWidth / img.naturalHeight));
        if (mobile) await photo.tap();
        else await photo.press("Enter");
        const dialog = page.getByRole("dialog", { name: "대화방 크게 보기" });
        await dialog.waitFor({ timeout: 5000 });
        const large = dialog.locator("img");
        await large.evaluate(img => img.decode());
        assert.equal(await large.getAttribute("src"), await image.getAttribute("src"));
        assert.ok((await large.boundingBox()).width > width);
        assert.ok(await dialog.evaluate(el => el.scrollWidth === el.clientWidth));
        if (!mobile) await page.keyboard.press("Escape");
        else if (index === 0) await page.touchscreen.tap(2, 100);
        else await dialog.getByRole("button", { name: "닫기" }).tap();
        await dialog.waitFor({ state: "hidden", timeout: 3000 });
        if (!mobile) assert.ok(await photo.evaluate(el => el === document.activeElement));
      }
      console.log(mobile ? "모바일" : "PC", path, "두 사진 확대 및 닫기 통과");
    }
    await page.close();
  }
} finally {
  await browser.close();
}
