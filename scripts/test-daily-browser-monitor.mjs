import assert from 'node:assert/strict';
import { monitor } from '../supabase/functions/operations-worker/monitor.mjs';

for (const [status, booking, talk, subject] of [
  ['passed', 'passed', 'passed', '정상'],
  ['passed', 'no_slots', 'weeks_locked', '일부 확인'],
  ['failed', 'failed', 'passed', '실패']
]) {
  const state = new Map();
  const sent = [];
  const fetcher = async (url, options) => {
    const body = options.body && JSON.parse(options.body);
    if (url.includes('api.resend.com')) {
      sent.push(body);
      return Response.json({ id: 'test' });
    }
    if (body) state.set(body.key, body.value);
    const key = new URL(url).searchParams.get('key')?.slice(3);
    return Response.json(state.has(key) ? [{ value: state.get(key) }] : []);
  };
  const checks = { '로그인': 'passed', '예약 시간 선택': booking, '토크방': talk, '로그아웃·재접근 제한': 'passed' };
  if (booking !== 'no_slots') checks['가입 인증 안내'] = status === 'failed' ? 'failed' : 'passed';
  const failures = {
    '가입 인증 안내': { step: 'confirm', reason: 'timeout' },
    '예약 시간 선택': { step: 'date', reason: 'blocked' },
    '토크방': { step: 'question', reason: 'timeout' }
  };
  const run = () => monitor({ SUPABASE_URL: 'https://test.invalid' }, { action: 'monitor_write', status, checks, failures }, fetcher);
  assert.equal((await run()).status, 'accepted');
  assert.equal((await run()).status, 'already_sent');
  assert.deepEqual(state.get('monitor:latest').checks, checks);
  assert.equal(sent.length, 1);
  for (const body of [sent[0].text, sent[0].html]) assert.match(body, /내일 오전 8시 50분/);
  assert.match(sent[0].text, /로그인 · .*\s+예약 시간 선택 · /);
  assert.ok(sent[0].subject.endsWith(subject));
  assert.equal(sent[0].html.match(/<tr>/g)?.length, Object.keys(checks).length);
  assert.ok(sent[0].html.includes('font-size:20px'));
  if (status === 'failed') {
    assert.match(sent[0].html, /#a33529[^>]*>실패<\/td>/);
    for (const body of [sent[0].html, sent[0].text]) {
      assert.match(body, /가입 인증 안내 · 이메일 인증 버튼 확인 — 15초/);
      assert.match(body, /예약 시간 선택 · 예약 날짜 선택 — 다른 화면 요소가 클릭을 막았어요/);
      assert.doesNotMatch(body, /첫 질문 선택/);
    }
    assert.equal(state.get('monitor:latest').failures.length, 2);
  } else assert.doesNotMatch(sent[0].html, /실패 원인/);
  for (const name of Object.keys(checks)) assert.ok(sent[0].html.includes(name));
  if (booking === 'no_slots') assert.ok(sent[0].text.includes('선택 가능한 시간 없음'));
}
console.log('단계별 결과·메일 본문·당일 중복 방지 통과');

// Chrome과 점검 계정 필요. 운영 사이트에서 메일 발송 없이 실행합니다.
// node --env-file=.env.monitor.local scripts/test-daily-browser-monitor.mjs --browser
if (process.argv.includes('--browser')) {
  const { createRequire } = await import('node:module');
  const { chromium } = createRequire(new URL('./server-monitor/package.json', import.meta.url))('playwright');
  const { checkBrowser } = await import('./server-monitor/check.mjs');
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    const goto = page.goto.bind(page);
    let shown = false;
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      if (url.endsWith('/membership/talk')) {
        const guide = page.locator('dialog[aria-label="푸시 알림 안내"]');
        await guide.waitFor({ state: 'attached' });
        await guide.evaluate(dialog => { if (!dialog.open) dialog.showModal(); });
        shown = await guide.isVisible();
      }
      return response;
    };
    const checks = {}, failures = {};
    await checkBrowser(page, process.env, checks, failures);
    console.log(checks, failures);
    assert.ok(shown);
    assert.deepEqual(failures, {});
    assert.equal(checks['로그아웃·재접근 제한'], 'passed');
  } finally {
    await browser.close();
  }
}
