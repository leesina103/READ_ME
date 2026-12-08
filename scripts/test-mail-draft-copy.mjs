// node scripts/test-mail-draft-copy.mjs [Google Docs API 응답 JSON 경로]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { emailBody } from '../supabase/functions/operations-worker/domain.mjs';
import { emailHtml } from '../supabase/functions/operations-worker/email-html.mjs';
import { parseMessageTemplates, renderMessage } from '../supabase/functions/operations-worker/message-templates.mjs';
import { manualMessageDocument } from './fixtures/manual-message-document.mjs';

const { chromium } = createRequire(new URL('./server-monitor/package.json', import.meta.url))('playwright');
const doc = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : manualMessageDocument();
const source = parseMessageTemplates(doc);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  for (const key of Object.keys(source.templates)) {
    const draft = renderMessage(source, key, { 이름: '양해나', '홈페이지 주소': 'https://example.com', '예약자별 전용 링크': 'https://example.com/manage/test' });
    await page.setContent(emailHtml(emailBody('확인', draft, '다음 단계 확인', draft, 'https://example.com')));
    await page.evaluate(() => document.body.append(document.createElement('textarea')));
    for (const heading of ['③ 보낼 메시지 초안', '⑤ 다음 메시지 초안']) {
      await page.getByRole('heading', { name: heading }).evaluate((h, lastLine) => {
        const range = document.createRange();
        const first = h.nextSibling;
        range.setStartBefore(first);
        let end = first;
        while (end && !(end.nodeName === 'BR' && range.toString().endsWith(lastLine))) {
          range.setEndAfter(end);
          end = end.nextSibling;
        }
        if (!end) throw new Error('문자 끝을 찾을 수 없습니다.');
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }, draft.split('\n').at(-1));
      await page.keyboard.press('Control+c');
      const input = page.locator('textarea');
      await input.fill('');
      await input.focus();
      await page.keyboard.press('Control+v');
      assert.equal(await input.inputValue(), draft, key + '번 ' + heading);
      await input.evaluate(el => el.blur());
    }
  }
  console.log('문자 ' + Object.keys(source.templates).length + '종의 두 초안 모두 복사·붙여넣기 일치');
} finally {
  await browser.close();
}
