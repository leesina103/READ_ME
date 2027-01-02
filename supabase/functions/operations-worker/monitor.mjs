import { koreanDay, emailBody, SITE } from './domain.mjs';
import { emailHtml } from './email-html.mjs';

const steps = {
  account: '점검 계정 설정 확인', browser: '브라우저 시작', execution: '브라우저 점검 실행',
  open: '화면 열기', pushGuide: '푸시 알림 안내 닫기',
  confirm: '이메일 인증 버튼 확인', expired: '만료된 링크 안내 확인', continueLogin: '로그인 화면으로 이동',
  date: '예약 날짜 선택', time: '예약 시간 선택', credentials: '계정 입력 및 로그인 버튼 클릭',
  birthYear: '출생연도 입력 전후 예약 버튼 확인',
  library: '로그인 후 내 서재 확인', schedule: '기수와 주차별 일정 확인', intro: '첫 만남에서 동료 소개 확인',
  week: '공개된 주차 선택', question: '첫 질문 선택', room: '질문 대화방에서 질문 내용 확인',
  logout: '내 서재에서 로그아웃', restricted: '로그아웃 후 내 서재 접근 차단 확인'
};
const reasons = {
  blocked: '다른 화면 요소가 클릭을 막았어요.',
  timeout: '15초 안에 화면이 준비되거나 동작이 완료되지 않았어요.',
  mismatch: '화면에 표시된 결과가 예상과 달랐어요.',
  network: '네트워크 오류로 페이지를 열지 못했어요.',
  unknown: '정확한 오류 원인을 확인하지 못했어요.'
};

// 브라우저 점검 전용 키는 이 두 작업에만 쓰며 예약·회원 데이터 접근을 허용하지 않습니다.
export async function monitor(env, input, fetcher = fetch) {
  const now = Date.now(), day = koreanDay(now);
  async function request(url, options) {
    const r = await fetcher(url, { ...options, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`${new URL(url).hostname} HTTP ${r.status}`);
    return r.json();
  }
  const db = (path, method = 'GET', body) => request(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const read = async key => (await db(`operations_state?key=eq.${encodeURIComponent(key)}&select=value`))[0]?.value;
  const save = (key, value) => db('operations_state', 'POST', { key, value, updated_at: new Date(now).toISOString() });
  const latest = input.action === 'monitor_read' || input.status === 'skipped_recent_success' ? await read('monitor:latest') : null;
  if (input.action === 'monitor_read') return { latest: latest || null };
  if (input.action !== 'monitor_write' || !['passed', 'failed', 'waiting', 'skipped_recent_success'].includes(input.status)) throw new Error('점검 결과 형식 오류');
  const stages = ['로그인', '회원 화면', '로그아웃', '재접근 제한', '실행 준비'];
  const stage = stages.includes(input.stage) ? input.stage : '실행 준비';
  const recent = latest?.status === 'passed' && now >= Date.parse(latest.checkedAt) && now - Date.parse(latest.checkedAt) < 168 * 3600000;
  if (input.status === 'skipped_recent_success' && !recent) throw new Error('최근 성공 기록 없음');
  const result = { status: input.status, checkedAt: new Date(now).toISOString(), stage };
  const names = ['로그인', '예약 시간 선택', '토크방', '로그아웃·재접근 제한'];
  if (Object.hasOwn(input.checks ?? {}, '가입 인증 안내')) names.unshift('가입 인증 안내');
  const labelsByCheck = { passed: '통과', failed: '실패', pending: '미실행', no_slots: '선택 가능한 시간 없음', weeks_locked: '첫 만남 입장 확인 · 주차 질문 공개 전' };
  if (input.checks !== undefined) {
    result.checks = {};
    for (const name of names) {
      const value = input.checks?.[name] ?? 'pending';
      if (!['passed', 'failed', 'pending'].includes(value) &&
          !(name === '예약 시간 선택' && value === 'no_slots') &&
          !(name === '토크방' && value === 'weeks_locked')) throw new Error('점검 단계 형식 오류');
      result.checks[name] = value;
    }
    const values = Object.values(result.checks);
    if (input.status === 'passed' && (values.includes('failed') || values.includes('pending'))) throw new Error('미완료 점검');
    result.stage = names.find(name => result.checks[name] === 'failed') || (input.status === 'passed' ? '점검 완료' : stage);
  }
  const failures = [];
  for (const name of [...names, '실행 준비']) {
    if (name === '실행 준비' ? input.status !== 'waiting' : result.checks?.[name] !== 'failed') continue;
    const { step, reason } = input.failures?.[name] ?? {};
    if (typeof step !== 'string' || !Object.hasOwn(steps, step)) continue;
    const message = typeof reason === 'string' && Object.hasOwn(reasons, reason) ? reasons[reason] : reasons.unknown;
    failures.push(`${name} · ${steps[step]} — ${message}`);
  }
  if (failures.length) result.failures = failures;
  if (input.status !== 'skipped_recent_success') await save('monitor:latest', result);
  await save(`monitor:day:${day}`, result);
  const mailKey = `monitor:mail:${day}`;
  const prior = await read(mailKey);
  if (prior?.status === 'accepted') return { status: 'already_sent', result };
  const labels = { passed: '정상', failed: '실패', waiting: '실행 대기', skipped_recent_success: '최근 7일 이내 성공으로 오늘 생략' };
  const needsAction = input.status === 'failed' || input.status === 'waiting';
  const details = result.checks
    ? names.map(name => name + ' · ' + labelsByCheck[result.checks[name]]).join('\n')
    : '로그인 점검 · ' + labels[input.status] + ' (' + stage + ')';
  const limited = Object.values(result.checks || {}).some(value => ['no_slots', 'weeks_locked'].includes(value));
  const summary = input.status === 'passed' && limited ? '일부 확인' : labels[input.status];
  const payload = prior?.payload || {
    from: env.OPS_MAIL_FROM, reply_to: 'readmebook.kr@gmail.com', to: [env.OPS_MAIL_TO],
    subject: '[READ ME] ' + day + ' 웹페이지 기능 점검 · ' + summary,
    text: emailBody(failures.length ? '실패 원인\n' + failures.join('\n') :
      needsAction ? '실패하거나 실행하지 못한 단계를 확인해 주세요.' : '아래에서 단계별 결과를 확인하세요.',
      '해당 없음(운영 점검)', '다음 점검은 내일 오전 8시 50분(한국 시간)에 예정되어 있습니다.',
      '해당 없음(운영 점검)', SITE + '/operations', details)
  };
  if (!prior?.payload) payload.html = emailHtml(payload.text, payload.subject);
  if (!prior) await save(mailKey, { status: 'pending', payload });
  const mail = await request('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.OPS_RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `readme-server-monitor-${day}` }, body: JSON.stringify(payload) });
  await save(mailKey, { status: 'accepted', id: mail.id });
  return { status: 'accepted', result };
}
