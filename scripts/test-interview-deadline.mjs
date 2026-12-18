// 서버 실행 후 node scripts/test-interview-deadline.mjs [사이트 주소] [open|closed]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('./server-monitor/package.json', import.meta.url))('playwright');
const [, , site = 'http://localhost:3000', expected = 'closed'] = process.argv;
assert.ok(['open', 'closed'].includes(expected));
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    if (expected === 'closed') {
      const instagram = 'https://www.instagram.com/readmebook_kr/';
      for (const [path, count] of Object.entries({
        '/': 2, '/meeting': 2, '/themes': 1, '/themes/relationship': 1,
        '/about': 1, '/signup': 1, '/interview': 2
      })) {
        await page.goto(site + path);
        assert.equal(await page.locator('.season-current__badge, a[href="/interview/apply"]').count(), 0, path);
        const links = page.locator('main a').filter({ hasText: '2기 소식 받기' });
        assert.equal(await links.count(), count, path);
        for (const link of await links.all()) assert.equal(await link.getAttribute('href'), instagram);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path);
      }
      if (width === 390) await page.getByLabel('주요 메뉴 열기').click();
      assert.ok(await page.locator('header a[href="/meeting"]:visible').filter({ hasText: '1기 모임 안내' }).count());
      // 외부 사이트 응답에 의존하지 않고 클릭으로 요청한 주소까지 확인합니다.
      await page.route(instagram, route => route.fulfill({ body: 'OK' }));
      await page.locator('header a:visible').filter({ hasText: '2기 소식 받기' }).click();
      await page.waitForURL(instagram);
      await page.goto(site + '/membership/apply/1');
      assert.ok((await page.locator('main').innerText()).includes('현재 신청할 수 있는 모임이 없습니다.'));
      assert.equal(await page.locator('main form, main input').count(), 0);
      await page.goto(site + '/interview/apply');
    } else {
      await page.goto(site + '/interview');
      await page.locator('main a[href="/interview/apply"]').first().click();
    }
    await page.waitForURL(site + '/interview/apply');
    const text = await page.locator('.interview-deadline').innerText();
    const note = await page.locator('.interview-apply-note').innerText();
    assert.ok(note.includes('이미 예약하셨나요?'));
    assert.equal(note.includes('12월'), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (expected === 'closed') {
      assert.ok(text.includes('1기 인터뷰 예약이 마감됐어요.'));
      assert.ok(text.includes('READ ME 2기 모집이 곧 시작됩니다.\n다음 이야기에서 만나요.'));
      assert.equal(await page.locator('main form').count(), 0);
    } else {
      for (const date of ['12월 14일(월)', '12월 18일(금), 19일(토)']) {
        assert.ok(text.includes(date), date);
      }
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
