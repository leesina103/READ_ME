import { bookingMessages, needsConfirmation, renderMessage } from './message-templates.mjs';

export const TASKS = '09d2add2-4718-4b06-9c8e-29a3f0a85b7a';
export const BOARD = '42baf476-cad5-816a-82f1-000b4b524d7e';
export const LEDGER = '401a0af7-5fb6-4731-8df8-be933ef50ff2';
export const MEMBERS = '1c730ca8-2d4a-45ff-bc4e-5f332bd86ff7';
export const isDailyRecipient = name => !['이신아', '시나'].includes(name?.trim());
export const webJoined = props => (props?.['웹 가입 완료 (6번 후)'] ?? props?.['웹 가입 완료'])?.checkbox === true;
export const isFormCheck = stage => /^(?:\d+기\s*)?가입 신청서 제출(?: 여부)? 확인$/.test(stage?.trim());
export const SITE = 'https://read-me-two-black.vercel.app';
export const koreanDay = value => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(value));
export const when = value => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
export const text = value => ({ rich_text: [{ text: { content: String(value).slice(0, 1900) } }] });
export const title = value => ({ title: [{ text: { content: String(value).slice(0, 1900) } }] });
export const readText = prop => (prop?.rich_text || prop?.title || []).map(x => x.plain_text ?? x.text?.content ?? '').join('');
export const done = page => page.in_trash || page.archived || ['완료', '취소'].includes(page.properties?.['상태']?.status?.name ?? page.properties?.['상태']?.select?.name);
export const interviewStages = new Set(['예약 안내', '전날 확인', '30분 전 안내', '인터뷰 기록', '결과 안내']);
const numbered = {
  '예약 안내': '예약 안내 (1번)', '30분 전 안내': '30분 전 안내 (2번)',
  '결과 안내': '결과 안내 (4번·5번)', '가입 안내': '가입 신청서 안내 (4-2번)'
};
export const taskField = (props, stage) => numbered[stage] in props ? numbered[stage] : stage;
export const stepDone = (page, stage) => done(page)
  || (page.properties?.['유입 경로']?.select?.name === '지인' && interviewStages.has(stage))
  || page.properties?.[stage === '인터뷰 기록' ? '인터뷰 기록 완료' : taskField(page.properties, stage)]?.checkbox === true;

export function interviewResultReminder(page, booking, now, templates) {
  const p = page.properties;
  if (booking?.no_show || stepDone(page, '결과 안내') || (readText(p['예약 ID']) && booking?.status !== 'booked')) return;
  const recorded = p['인터뷰 날짜']?.date?.start;
  const start = booking?.interview_slots?.starts_at || recorded;
  if (!start || !Number.isFinite(Date.parse(start))) return;
  const day = koreanDay(now);
  const endDay = start.includes('T') ? koreanDay(Date.parse(start) + 30 * 60000) : start;
  const days = (Date.parse(day) - Date.parse(endDay)) / 86400000;
  if (days < 1) return;
  const name = booking?.name || readText(p['참여자 이름']);
  const timing = days === 1 ? '인터뷰 다음 날' : days === 2 ? '결과 안내 마지막 날' : '기한 경과 · 인터뷰 후 ' + days + '일';
  const due = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' }).format(Date.parse(day) + 2 * 86400000) + ' 오후 11시 59분';
  const cohort = booking?.cohort ?? page.cohort ?? '1기';
  const values = { '이름': name, '기수': cohort, '기수 번호': cohort.slice(0, -1), '홈페이지 주소': SITE, '월 일 오전/오후 시': due };
  const invite = page.invitationReady === false ? cohort + ' 초대장 페이지 준비 전입니다. 입금 안내 문자는 페이지를 확인한 뒤 보내 주세요.' : renderMessage(templates, '4', values).replace(/ \(발송일로부터 2일 이내\)| \(기한 메모:[^()\n]*\)/g, '');
  return [
    name + '님 인터뷰 결과 안내 · ' + timing,
    '인터뷰 날짜 · ' + endDay,
    p['인터뷰 기록 완료']?.checkbox ? '결과를 정한 뒤 해당하는 문자 한 통을 보내 주세요.' : '인터뷰 진행 여부 먼저 확인 · 실제 진행했다면 기록을 마치고 결과를 정해 주세요.',
    '이미 보냈다면 발송 내역을 확인하고 노션의 ‘결과 안내’만 체크하세요. ' + page.url,
    '', '4번 · 초대하는 경우', invite,
    '', '5번 · 이번 기수에 함께하지 못하는 경우', renderMessage(templates, '5', values),
    '', '초대 문자의 입금 기한은 오늘 발송 기준입니다. 다른 날 보낼 때는 실제 발송일 이틀 뒤 밤 11시 59분으로 바꿔 주세요.'
  ].join('\n');
}

export function plan(booking, now, meet = '', templates) {
  const start = Date.parse(booking.interview_slots.starts_at);
  const created = Date.parse(booking.updated_at);
  const dayBefore = Date.parse(`${koreanDay(start - 86400000)}T09:00:00+09:00`);
  const { reservation, reminder, thanks } = bookingMessages(templates, { ...booking, meetUrl: meet }, SITE, now);
  const dayBeforeDraft = '해당 없음(운영자 일정 확인)';
  const nextIsDayBefore = created <= dayBefore && now < start - 3600000;
  const entries = [
    ['예약 안내', created, start, reservation, nextIsDayBefore ? '전날 인터뷰 일정 확인' : '시작 30분 전 Meet 안내 발송', nextIsDayBefore ? dayBeforeDraft : reminder],
    ['전날 확인', dayBefore, start - 3600000, dayBeforeDraft, '시작 30분 전 Meet 안내 발송', reminder],
    ['30분 전 안내', start - 3600000, start, reminder, '인터뷰 진행 여부 확인 후 기록 작성', thanks],
    ['인터뷰 기록', start + 1800000, start + 86400000, thanks, '실제 진행 여부와 운영진 논의 결과 확인 후 1~2일 내 안내', needsConfirmation('운영진 논의 결과에 따라 문서 4번(초대) 또는 5번(함께하지 못하는 경우)을 선택하세요.')]
  ];
  return entries.filter(([stage, due, end]) => (stage !== '전날 확인' || created <= due) && end > created).map(([stage, due, end, draft, next, nextDraft]) => ({
    key: `booking:${booking.id}:${booking.updated_at}:${stage}`, stage, due, end, draft, next, nextDraft,
    actionable: booking.status === 'booked' && now >= due && now < end,
    action: stage === '전날 확인' ? '예약 일정을 확인하고 노션의 ‘전날 확인’에 체크하세요.' : stage === '30분 전 안내' ? `${when(start - 1800000)}에 안내 문자를 보내세요.` : stage === '인터뷰 기록' ? '종료 예정 시각입니다. 실제 진행 여부를 확인하고 기록을 작성하세요. 30분 소요를 기준으로 계산했습니다.' : `${stage} 메시지 발송 여부를 확인하세요.`
  }));
}

export function payment(member, number = 1) {
  const p = member.properties;
  if (p['회비 납부']?.select?.name !== '납부') return null;
  const payer = readText(p['입금자명']).trim();
  const amount = p['실제 입금액']?.number;
  const date = p['입금일']?.date?.start;
  const missing = [];
  if (!payer) missing.push('입금자명');
  if (amount == null) missing.push('실제 입금액');
  if (!date) missing.push('입금일');
  const issues = [];
  if (missing.length) issues.push(`${missing.join('·')} 입력 필요`);
  if (amount != null && (!Number.isSafeInteger(amount) || amount <= 0)) issues.push('실제 입금액 확인 필요');
  return { key: `member:${member.id}:cohort:${number}:payment`, payer, amount, date, name: readText(p['이름']), memberId: member.id, issues: issues.length ? issues : undefined };
}

export const statusLabel = value => ({ passed: '정상', failed: '실패', waiting: '확인 대기', skipped_recent_success: '최근 성공으로 생략' }[value] || value);

export function emailBody(action, draft, next, nextDraft, url, automated = '아래 업무의 확인 결과를 정리했습니다.') {
  return [
    `① 자동 처리 결과\n${automated}`,
    `② 직접 할 일\n${action}`,
    `③ 보낼 메시지 초안\n${draft}`,
    `④ 다음 행동\n${next}`,
    `⑤ 다음 메시지 초안\n${nextDraft}`,
    `확인 링크\n${url}`
  ].join('\n\n');
}
