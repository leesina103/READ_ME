import { koreanDay, readText, webJoined } from './domain.mjs';
import { cohorts, second } from './cohorts.mjs';

function interviewChecks(pages) {
  const checks = Object.create(null);
  for (const {properties:p} of pages) {
    const id = readText(p['예약 ID']).trim();
    if (!id) continue;
    if (Object.hasOwn(checks, id) || (p['상태']?.select ?? p['상태']?.status)?.name === '취소') {
      checks[id] = null;
      continue;
    }
    const outcome = p['인터뷰 결과']?.select?.name;
    checks[id] = {
      attended: p['인터뷰 기록 완료']?.checkbox === true || ['합격','불합격','초대','미선정'].includes(outcome),
      passed: ['합격','초대'].includes(outcome),
      paid: p['입금 확인']?.checkbox === true
    };
  }
  return Object.fromEntries(Object.entries(checks).filter(([,value]) => value));
}

function rate(count, base) {
  return base ? (100 * count / base).toFixed(1) + '% (' + count + '/' + base + ')' : '산출 불가';
}

const name = value => value?.trim().normalize('NFC') || '';
const outcome = p => p['인터뷰 결과']?.select?.name;
const invited = p => ['합격','초대'].includes(outcome(p));
const known = p => invited(p) || ['불합격','미선정'].includes(outcome(p));
const friend = p => p['유입 경로']?.select?.name === '지인';

const confirmed = member => member.properties['참여 상태']?.select?.name === '확정' &&
  member.properties['역할']?.select?.name === '회원';

function forecast(paid, goal, period, day) {
  const {opens, closes} = period ?? {};
  const ms = 86400000;
  const left = (Date.parse(closes) - Date.parse(day)) / ms;
  const elapsed = (Date.parse(day) - Date.parse(opens)) / ms;
  const gap = goal - paid.length;
  if (!Number.isInteger(left) || !Number.isInteger(elapsed) || opens > closes) return '모집 전망 · 모집 기간 미확인';
  if (elapsed < 0) return '모집 시작 예정 · ' + opens;
  if (left < 0) return '모집 종료 · ' + closes;
  const timing = '모집 마감 ' + closes + (left ? ' · D-' + left : ' · 오늘');
  if (gap <= 0) return timing + ' · 🟢 목표 달성';
  if (!left) return timing + ' · 오늘 ' + gap + '명 추가 필요';
  const pace = timing + ' · 주당 평균 ' + (gap * 7 / left).toFixed(1) + '명 필요';
  if (elapsed < 7) return pace + '\n⚪ 판단 보류 · 모집 시작 후 7일 미만';
  // 오늘은 아직 집계 중이므로 어제까지 완료된 7일만 속도 계산에 사용한다.
  const start = koreanDay(Date.parse(day) - 7 * ms);
  let recent = 0;
  for (const member of paid) {
    const date = member.properties['입금일']?.date?.start;
    const when = Number.isFinite(Date.parse(date)) && koreanDay(date);
    if (!when || when > day) return pace + '\n⚪ 판단 보류 · 입금일 확인 필요';
    if (when >= start && when < day) recent++;
  }
  const summary = pace + '\n어제까지 7일간 신규 납부 ' + recent + '명';
  if (!paid.length && elapsed < 14) return summary + ' · ⚪ 판단 보류 · 첫 2주 내 납부 실적 없음';
  const estimate = paid.length + recent * left / 7;
  const status = estimate >= goal ? '🟢 순항' : estimate >= goal * 0.8 ? '🟡 주의' : '🔴 위험';
  const eta = estimate >= goal ? koreanDay(Date.parse(day) + Math.ceil(gap * 7 / recent) * ms) :
    recent ? '마감 내 달성 어려움' : '산출 불가';
  return summary + ' · ' + status + ' · 마감 예상 ' + Math.floor(estimate) + '명 · 목표 달성 예상일 ' + eta +
    (estimate < goal ? '\n홍보 제안 · 전환 실적이 좋은 채널에 모집 공지를 다시 올려 보세요.' : '');
}

export function goalSummary(roster, target, period, day) {
  const title = '2기 모집 목표';
  if (!roster?.members) return title + ' · 확정 명단 미확인';
  const members = roster.members.filter(confirmed);
  const payments = members.filter(m => m.properties['회비 납부']?.select?.name === '납부');
  const paid = payments.length;
  const groups = roster.groups;
  const capacity = 6;
  const goal = target ?? (groups?.length || 0) * capacity;
  const progress = goal ? '목표 ' + goal + '명 · 달성률 ' + (100 * paid / goal).toFixed(1) + '% · ' +
    (paid > goal ? '목표 초과 ' + (paid - goal) + '명' : paid === goal ? '목표 달성' : '목표까지 ' + (goal - paid) + '명')
    : '정원 등록 전 · 달성률 산출 보류';
  const lines = [title + ' · 확정 및 납부 ' + paid + '명 · ' + progress];
  if (goal && day) lines.push(forecast(payments, goal, period, day));
  if (members.length > paid) lines.push('확정 명단 중 납부 미확인 ' + (members.length - paid) + '명 제외');
  if (!groups?.length) lines.push(groups ? '모임별 잔여석 · 그룹 등록 전' : '모임별 잔여석 미확인');
  else {
    const format = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    lines.push('홈페이지 좌석 기준 · 가입 및 전환 대기 포함');
    const sorted = [...groups].sort((a,b) => a.id.localeCompare(b.id));
    for (const [i,g] of sorted.entries()) {
      const first = Math.min(...g.talk_meetings.map(m => Date.parse(m.starts_at)));
      const label = '모임 ' + (i+1) + ' · ' + (Number.isFinite(first) ? format.format(first) : '일정 미정');
      const n = g.reserved_count;
      lines.push(label + ' · ' + (Number.isSafeInteger(n) && n >= 0
        ? n + '/' + capacity + '석 · ' + (n > capacity ? '정원 초과 확인' : '잔여 ' + (capacity-n) + '석')
        : '좌석 미확인'));
    }
  }
  return lines.join('\n');
}

function routes(pages, roster) {
  const tasks = pages.map(page => page.properties).filter(p => p['구분']?.select?.name === '참여자' &&
    (p['상태']?.status ?? p['상태']?.select)?.name !== '취소');
  const decisions = tasks.filter(p => !friend(p) && known(p));
  const passed = decisions.filter(invited);
  const settled = passed.filter(p => p['입금 확인']?.checkbox);
  const lines = [];
  if (decisions.length) lines.push('일반 모집 결과 기록 ' + decisions.length + '건 · 통과 ' + rate(passed.length,decisions.length) +
    ' · 통과 후 입금 확인 ' + rate(settled.length,passed.length));
  if (!roster?.members || !roster.applications) return ['확정 명단 미확인', ...lines];
  const members = roster.members.filter(confirmed);
  const groups = {지인:[], '일반 모집':[], 재참여:[], '경로 미확인':[]};
  for (const member of members) {
    const p = member.properties;
    const who = name(readText(p['이름']));
    const unique = who && members.filter(m => name(readText(m.properties['이름'])) === who).length === 1;
    const apps = roster.applications.filter(a => a.status === 'approved' && name(a.name) === who);
    const matches = tasks.filter(t => t['회원']?.relation?.length
      ? t['회원'].relation.length === 1 && t['회원'].relation[0].id === member.id
      : unique && name(readText(t['참여자 이름'])) === who);
    let route = '경로 미확인';
    if (unique && apps.length === 1 && apps[0].returning === true) route = '재참여';
    else if (!apps.some(a => a.returning) && matches.length === 1) {
      if (friend(matches[0])) route = '지인';
      else if (invited(matches[0])) route = '일반 모집';
    }
    groups[route].push(p);
  }
  const counts = Object.entries(groups).map(([route,rows]) => {
    if (!rows.length) return route + ' 0명';
    const paid = rows.filter(p => p['회비 납부']?.select?.name === '납부').length;
    return route + ' ' + rows.length + '명 (납부 ' + paid + '명 · 웹 가입 ' + rows.filter(webJoined).length + '명)';
  });
  return ['확정 회원 ' + members.length + '명 · ' + counts.join(' / '), ...lines];
}

export async function recruitment(query, db, rosters, day) {
  const period = await db('reapply_settings?select=opens,closes&cohort=eq.' + encodeURIComponent(second.label))
    .then(rows => rows[0]).catch(() => null);
  const lines = await Promise.all(cohorts.map(async config => {
    try {
      const pages = await query(config.tasks);
      const summary = [config.label, ...routes(pages,rosters.get(config.label))].join(' · ');
      const r = await db('rpc/operations_recruitment_funnel','POST',{
        p_cohort:config.label, p_checks:interviewChecks(pages)
      });
      const keys = ['booked','cancelled','absent','missing','attended','passed','paid','paid_after_pass',
        'applied','applied_after_payment','approved','joined','unlinked_apps'];
      if (!keys.every(k => Number.isSafeInteger(r[k]) && r[k] >= 0)) throw Error();
      const booking = '웹 예약 ' + r.booked + '건 (취소 ' + r.cancelled + '건 제외, 노쇼 ' + r.absent + '건 포함)';
      if (!r.booked) return summary + '\n' + booking + ' · 전환율 산출 불가';
      return [
        summary, booking,
        r.missing ? '체크표 미연결 ' + r.missing + '건 · 전체 예약 기준 진행·통과·입금률 산출 보류'
          : '진행 확인 ' + rate(r.attended,r.booked) + ' · 통과 ' + rate(r.passed,r.attended) + ' · 통과 후 입금 ' + rate(r.paid_after_pass,r.passed),
        '웹 연결분 · 입금 후 신청 ' + rate(r.applied_after_payment,r.paid) + ' · 연결 신청 중 승인 ' + rate(r.approved,r.applied) + ' · 승인 후 웹 가입 ' + rate(r.joined,r.approved),
        '신청 연결 ' + r.applied + '건 · 미연결 예약 ' + (r.booked-r.applied) + '건 · 미연결 신청 ' + r.unlinked_apps + '건 (지인 등 포함 가능)'
      ].join('\n');
    } catch {
      return config.label + ' · 모집 전환율 미확인';
    }
  }));
  return [goalSummary(rosters.get(second.label), second.recruitmentTarget, period, day),
    '기수별 누적 모집 전환율 · 조회 시점의 확인 기록 기준',
    ...lines, '확정 명단과 웹 예약은 별도 집계입니다. 예약과 신청은 같은 기수·이름·전화번호가 1대1로 맞는 경우만 추정 연결합니다. 미연결·미기록은 이탈을 뜻하지 않습니다.'].join('\n');
}
