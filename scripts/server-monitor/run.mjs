import { checkBrowser } from './check.mjs';

const env = process.env;
const checks = {};
const failures = {};
let browser, status = 'waiting';
let preparation = 'account';
try {
  if (!env.MONITOR_TEST_EMAIL || !env.MONITOR_TEST_PASSWORD) throw new Error('설정 누락');
  preparation = 'browser';
  const { chromium } = await import('playwright');
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  preparation = 'execution';
  await checkBrowser(page, env, checks, failures);
  status = Object.values(checks).includes('failed') ? 'failed' : 'passed';
} catch {
  failures['실행 준비'] = { step: preparation, reason: 'unknown' };
  status = 'waiting';
} finally {
  await browser?.close().catch(() => {});
}
try {
  const response = await fetch(env.MONITOR_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.MONITOR_JWT}`, 'x-readme-token': env.MONITOR_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'monitor_write', status, checks, failures }),
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('점검 서버 응답 실패');
  const { status: mail } = await response.json();
  console.log(JSON.stringify({ status, checks, failures, mail }));
  if (!['accepted', 'already_sent'].includes(mail)) process.exitCode = 1;
} catch { console.log('점검 결과 저장 또는 알림 접수 실패'); process.exitCode = 1; }
if (status !== 'passed') process.exitCode = 1;
