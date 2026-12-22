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
  const run = () => monitor({ SUPABASE_URL: 'https://test.invalid' }, { action: 'monitor_write', status, checks }, fetcher);
  assert.equal((await run()).status, 'accepted');
  assert.equal((await run()).status, 'already_sent');
  assert.deepEqual(state.get('monitor:latest').checks, checks);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /예약 시간 선택 · .*\s+로그인 · /);
  assert.ok(sent[0].subject.endsWith(subject));
  assert.equal(sent[0].html.match(/<tr>/g)?.length, Object.keys(checks).length);
  assert.ok(sent[0].html.includes('font-size:20px'));
  if (status === 'failed') assert.match(sent[0].html, /#a33529[^>]*>실패<\/td>/);
  for (const name of Object.keys(checks)) assert.ok(sent[0].html.includes(name));
  if (booking === 'no_slots') assert.ok(sent[0].text.includes('선택 가능한 시간 없음'));
}
console.log('단계별 결과·메일 본문·당일 중복 방지 통과');
