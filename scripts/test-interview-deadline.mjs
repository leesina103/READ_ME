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
    await page.goto(site + '/interview');
    await page.locator('main a[href="/interview/apply"]').first().click();
    await page.waitForURL(site + '/interview/apply');
    const text = await page.locator('.interview-deadline').innerText();
    const note = await page.locator('.interview-apply-note').innerText();
    assert.ok(note.includes('이미 예약하셨나요?'));
    assert.equal(note.includes('12월'), false);
    for (const date of ['12월 14일(월)', '12월 18일(금), 19일(토)']) {
      assert.ok(text.includes(date), date);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (expected === 'closed') {
      assert.ok(text.includes('1기 인터뷰 예약이 마감됐어요.'));
      assert.equal(await page.locator('main form').count(), 0);
    } else {
      assert.ok(note.includes('1:1 온라인'));
      assert.ok(text.includes('12월 16일(수)까지만'));
      const days = page.getByRole('gridcell');
      const last = days.last();
      assert.equal(await last.getAttribute('aria-label'), '12월 16일 (수)');
      assert.ok(await page.getByRole('button', { name: '다음 달' }).isDisabled());
      await last.click();
      await page.locator('.interview-time-fieldset > p').filter({ hasText: '12월 16일 (수)' }).waitFor();
      const time = page.getByRole('radio').last();
      await time.locator('..').click();
      assert.ok(await time.isChecked());
      assert.equal(await page.locator('input[name=slotId]').inputValue(), await time.inputValue());
    }
    console.log(width, expected, '예약 안내와 마감 상태 확인 통과');
    await page.close();
  }
} finally {
  await browser.close();
}
