// 서버 실행 후 node scripts/test-interview-deadline.mjs [사이트 주소] [open|closed]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('./server-monitor/package.json', import.meta.url))('playwright');
const [, , site = 'http://localhost:3000', expected = 'open'] = process.argv;
assert.ok(['open', 'closed'].includes(expected));
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    const checkWidth = async () => assert.ok(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth), page.url());
    for (const path of ['/', '/meeting', '/themes', '/interview']) {
      await page.goto(site + path);
      await checkWidth();
      assert.ok(await page.locator('main a[href="/themes/self"]').count(), path);
      if (path !== '/themes') assert.ok(await page.locator('main a[href="/interview/apply"]').count(), path);
      if (path === '/meeting') assert.match(await page.locator('main').innerText(), /1기/);
    }
    await page.goto(site + '/themes/change');
    assert.equal(await page.locator('.theme-session-preview').count(), 1);
    await page.goto(site + '/');
    await page.locator('main a[href="/themes/self"]').first().click();
    await page.waitForURL(site + '/themes/self');
    assert.equal(await page.locator('.theme-session-preview').count(), 0);
    const books = await page.locator('.theme-session-list').innerText();
    for (const book of ['너 자신의 이유로 살라', '아들러 성격 상담소', '나는 나로 살기로 했다', '자기 결정']) {
      assert.ok(books.includes(book), book);
    }
    await checkWidth();
    await page.locator('main a[href="/interview/apply"]').click();
    await page.waitForURL(site + '/interview/apply');
    assert.equal(await page.locator('.interview-deadline h2').innerText(), '2기 인터뷰 예약');
    assert.ok(await page.locator('.interview-apply-note').innerText().then(text => text.includes('이미 예약하셨나요?')));
    await checkWidth();
    if (expected === 'open') {
      assert.equal(await page.locator('.interview-calendar__header strong').innerText(), '2027년 1월');
      const days = page.getByRole('gridcell');
      for (const day of [days.first(), days.last()]) {
        const date = await day.getAttribute('aria-label');
        assert.match(date, /^1월 /);
        await day.click();
        await page.locator('.interview-time-fieldset > p').filter({ hasText: date }).waitFor();
        const time = page.getByRole('radio').last();
        await time.locator('..').click();
        assert.ok(await time.isChecked());
        assert.equal(await page.locator('input[name=slotId]').inputValue(), await time.inputValue());
      }
    } else {
      assert.equal(await page.locator('main form').count(), 0);
      assert.ok(await page.locator('.interview-apply-empty').innerText().then(text => text.includes('예약 가능한 일정')));
    }
    console.log(width, expected, '2기 도서와 인터뷰 예약 경로 확인 통과');
    await page.close();
  }
} finally {
  await browser.close();
}
