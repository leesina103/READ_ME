import assert from 'node:assert/strict';
import { briefing } from '../supabase/functions/operations-worker/briefing.mjs';
import { COHORT_TASKS, runCohortOperations, sessionSchedule } from '../supabase/functions/operations-worker/cohort-operations.mjs';
import { MEMBERS, BOARD, readText, text, title } from '../supabase/functions/operations-worker/domain.mjs';

const date = start => ({ date: { start } });
const option = name => ({ select: { name } });
const template = {
  '8': '[이름]님, 일주일 뒤 READ ME 모임에서 《[책 제목]》을 함께 이야기해요.\n모임은 [날짜·요일·시간]이에요.\n\n[날짜]까지 [주차]주차 사전 질문에 답해 주세요.\n이미 답을 남기셨다면 준비는 끝이에요.\n[이번 회차 사전 질문 링크]\n\n모임에서는 미리 적어 온 생각을 나눠요.\n\n첫 모임이 어떻게 진행되는지 미리 살펴보세요.\n→ 1기 진행 방식 자세히 보기\nhttps://example.com/meeting#program-guide\n\n내 모임 /my#my-confirmed-group',
  '8-1': '[이름]님 내 모임 장소 /my#my-confirmed-group\n[사전 질문 미작성인 경우: 안내]\n[첫 모임이며 자기소개도 미작성인 경우: 안내]',
  '8-2': '[이름]님 [장소·주소] [책 제목·준비물]',
  '9': '[이름]님 [날짜·일요일] [해당 주차 링크]',
  '9-1': '[이름]님 [해당 주차 링크]',
  '10': '[이름]님 [중간 후기 링크]',
  '11': '[이름]님 [날짜·요일·시간] [파티 초대장 링크] [신청 기한]',
  '12': '[이름]님 [전체 기수 후기 링크]',
  '13': '[이름]님 [파티 후기 링크]'
};
const schedule = (name, days) => ({ id: name, properties: {
  '날짜': title(name), '시간': text('15:00–18:00'), '장소': text('모임 장소'), '준비물': text('없음'),
  ...Object.fromEntries(days.map((day, i) => [`${i + 1}회차`, date(day)]))
} });
const schedules = [
  schedule('매주 금요일', ['2026-12-18', '2027-01-08', '2027-01-22', '2027-02-05']),
  schedule('매주 토요일', ['2026-12-19', '2027-01-09', '2027-01-23', '2027-02-06'])
];
const person = (id, name, group) => ({ id, properties: { '이름': title(name), '모임': option(group), '역할': option('회원') } });
const members = [person('a', '가 회원', '금요일 15:00–18:00'), person('b', '나 회원', '금요일 15:00–18:00'), person('c', '다 회원', '미정')];
const rows = [], notices = [], states = new Map();
const applicants = [], staffTasks = [];
const cutoff = '2027-01-06T19:00:00+09:00';
members[0].properties['닉네임'] = text('별');
let venue = '모임 공간\n테스트 주소', introduced = true;
let answered = true, failMail = false;
const match = () => schedules.flatMap((s, group) => [1, 2, 3, 4].map(round => ({ group, round, at: new Date(sessionSchedule(s, round).start).toISOString() })));
const venues = [];
const run = (at, dryRun = false, dailyAgenda, dailySent = false) => runCohortOperations({ now: Date.parse(at), dryRun, dailyAgenda, dailySent, templates: { templates: template, venues }, checkTime() {},
  query: async source => source === MEMBERS ? members : source === COHORT_TASKS ? rows : source === BOARD ? staffTasks : schedules,
  db: async path => {
    if (path.endsWith('operations_agenda_data')) return { applications: applicants, groups: ['금요일', '토요일'].map((name, i) => ({
      id: i + 1, name, talk_meetings: match().filter(m => m.group === i).map(m => ({ week_number: 2 * m.round - 1, starts_at: m.at, venue }))
    })) };
    if (path.endsWith('operations_meeting_progress')) return [{ group_id: 1, full_name: '별', introduced, completed_weeks: answered ? [1, 3] : [] }];
    throw new Error('예상하지 않은 웹 조회');
  },
  ensurePage: async (source, keyProperty, key, properties) => {
    const page = { id: key, url: 'https://notion.invalid/' + key, properties: { ...properties, [keyProperty]: text(key) } };
    (source === BOARD ? staffTasks : rows).push(page);
    return page;
  },
  notion: async (path, method, { properties }) => {
    assert.equal(method, 'PATCH');
    const page = [...rows, ...staffTasks].find(r => 'pages/' + r.id === path);
    Object.assign(page.properties, properties);
    return page;
  },
  state: async key => states.get(key), save: async (key, value) => states.set(key, value),
  send: async (key, subject, body) => {
    if (failMail) throw new Error('메일 일시 실패');
    assert.ok(!notices.some(m => m.key === key));
    notices.push({ key, subject, body });
  }
});
const row = (person, round) => rows.find(r => r.id === `cohort:1:${person}:${round}`);
{
  let starts;
  const collect = (_, __, sections) => { starts = sections.starts; };
  const summary = day => briefing(day, starts, null, { checks: [] }, null, false, 0);
  await run('2026-12-30T09:00:00+09:00', true, collect);
  assert.equal(starts.length, 4, '확정 참여자가 없는 토요일 제외');
  assert.match(summary('2026-12-30'), /이번 주 점검할 모임 없음/);
  assert.match(summary('2027-01-01'), /1월 8일 .*D-7/);
  members[2].properties['모임'] = option('토요일 15:00–18:00');
  await run('2027-01-02T09:00:00+09:00', true, collect);
  assert.match(summary('2027-01-02'), /1월 9일 .*D-7/);
  assert.match(summary('2027-01-06'), /1월 9일 .*D-3/);
  members[2].properties['모임'] = option('미정');
}
{
  const now = '2026-12-28T19:00:00+09:00';
  for (let i = 0; i < 3; i++) await run('2026-12-10T09:00:00+09:00');
  members[1].properties['정규 모임 안내 제외'] = { checkbox: true };
  row('b', 1).properties['실천과 기록 안내'] = { checkbox: true };
  await run(now);
  assert.match(notices.find(m => m.subject.includes('사전 질문 안내')).body, /가 회원/);
  assert.ok(notices.every(m => !m.body.includes('나 회원')));
  assert.equal(row('b', 1).properties['실천과 기록 안내'].checkbox, true);
  assert.equal(row('b', 1).properties['실천·기록 마감 알림 예정'].date, null);
  for (const round of [2, 3, 4]) {
    for (const task of ['사전 질문 안내', '사전 질문 마감 알림', '모임 전날 안내', '실천과 기록 안내', '실천·기록 마감 알림']) {
      assert.equal(row('b', round).properties[task + ' 예정'].date, null);
    }
  }
  for (const day of ['2027-01-06','2027-01-15','2027-01-18','2027-02-15']) await run(day + 'T19:00:00+09:00');
  for (const label of ['파티 초대', '중간 후기 요청', '전체 후기 요청']) {
    assert.ok(notices.some(m => m.subject.includes(label) && m.body.includes('나 회원')), label);
  }
  assert.equal(row('b', 2).properties['사전 질문 안내 예정'].date, null);
  delete members[1].properties['정규 모임 안내 제외'];
  rows.length = staffTasks.length = notices.length = 0;
  states.clear();
}
{
  const now = '2026-12-24T15:00:00+09:00';
  members[1].properties['모임'] = option('토요일');
  const noticesOnBoard = () => staffTasks.filter(t => t.id.startsWith('notice-board:'));
  await run(now, true);
  assert.equal(noticesOnBoard().length, 0);
  for (let i = 0; i < 5; i++) assert.equal((await run(now)).agendaError, undefined);
  const tasks = noticesOnBoard();
  assert.equal(tasks.length, 17, '2회차 공통 1건과 그룹별 4건, 이후 회차별 6건');
  assert.equal(readText(tasks[0].properties['할 일']), '[8번] 금·토 그룹 전체 · 2회차 사전 질문 안내 문자 발송');
  assert.equal(tasks[0].properties['목표 마감일'].date.start, '2026-12-27');
  assert.equal(row('a', 2).properties['사전 질문 안내 예정'].date.start, '2026-12-27T10:00:00.000Z');
  assert.equal(tasks.filter(t => t.properties['목표 마감일'].date.start === '2027-01-07').length, 2);
  const later = '2026-12-28T09:00:00+09:00';
  tasks[1].properties['운영 메모'] = text('운영 안내에서 대상과 문구를 확인하고 직접 발송한 뒤 회원별 운영 체크표와 현황판에 완료 표시하세요.');
  tasks[2].properties['운영 메모'] = text('직접 작성한 내용');
  members[1].properties['역할'] = option('가이드');
  members[2].properties['모임'] = option('금요일');
  members[2].properties['정규 모임 안내 제외'] = { checkbox: true };
  row('a', 2).properties['사전 질문 안내'] = { checkbox: true };
  await run(later);
  assert.match(readText(tasks[1].properties['운영 메모']), /자동으로 완료/);
  assert.equal(readText(tasks[2].properties['운영 메모']), '직접 작성한 내용');
  assert.equal(tasks[0].properties['상태'].select.name, '대기', '토요일 가이드가 남으면 공통 업무 유지');
  row('b', 2).properties['사전 질문 안내'] = { checkbox: true };
  await run(later, true);
  assert.equal(tasks[0].properties['상태'].select.name, '대기', '미리보기에서는 완료하지 않음');
  await run(later);
  assert.equal(tasks[0].properties['상태'].select.name, '완료', '예정일이 지난 공통 업무도 전원 체크 시 완료');
  row('a', 2).properties['사전 질문 마감 알림'] = { checkbox: true };
  row('a', 2).properties['모임 전날 안내'] = { checkbox: true };
  const saturday = tasks.find(t => readText(t.properties['할 일']).startsWith('[8-2번] 토요일'));
  saturday.properties['상태'] = option('취소');
  row('b', 2).properties['모임 전날 안내'] = { checkbox: true };
  row('b', 2).properties['사전 질문 안내'] = { checkbox: false };
  await run(later);
  assert.equal(tasks.filter(t => t.properties['상태'].select.name === '완료').length, 3);
  assert.equal(saturday.properties['상태'].select.name, '취소');
  assert.equal(tasks.find(t => readText(t.properties['할 일']).startsWith('[8-1번] 토요일')).properties['상태'].select.name, '대기');
  members[1].properties['역할'] = option('회원');
  members[2].properties['모임'] = option('미정');
  delete members[2].properties['정규 모임 안내 제외'];
  schedules[1].properties['4회차'] = date('2027-02-13');
  await run(now);
  assert.equal(noticesOnBoard().length, 17);
  assert.equal(tasks.at(-1).properties['목표 마감일'].date.start, '2027-02-12');
  assert.equal(tasks[0].properties['상태'].select.name, '완료');
  assert.equal(row('a', 2).properties['사전 질문 안내'].checkbox, true);
  schedules[1].properties['4회차'] = date('2027-02-06');
  members[1].properties['모임'] = option('금요일 15:00–18:00');
  rows.length = staffTasks.length = notices.length = 0;
  states.clear();
}
const round2 = sessionSchedule(schedules[0], 2);
assert.equal(sessionSchedule(schedules[0], 2, { number: 2 }).stages[0][1], Date.parse('2027-01-01T19:00:00+09:00'));
assert.equal(round2.stages[1][1], Date.parse(cutoff));
for (const group of schedules) {
  assert.equal(sessionSchedule(group, 2).stages[0][1], Date.parse('2026-12-27T19:00:00+09:00'));
  assert.equal(sessionSchedule(group, 1).stages[5][1], Date.parse('2027-01-03T19:00:00+09:00'));
  assert.equal(sessionSchedule(group, 1, { number: 2 }).recordDue, Date.parse('2026-12-27T23:59:00+09:00'));
  for (const [i, day] of ['2026-12-20','2027-01-10','2027-01-24','2027-02-07'].entries()) {
    assert.equal(sessionSchedule(group, i + 1).stages[4][1], Date.parse(day + 'T15:00:00+09:00'));
  }
}
assert.equal(round2.recordDue, Date.parse('2027-01-17T23:59:00+09:00'));
assert.equal(sessionSchedule(schedules[0], 1).stages[0][1], Date.parse('2026-12-11T19:00:00+09:00'));
assert.equal(sessionSchedule(schedules[1], 1).stages[0][1], Date.parse('2026-12-12T19:00:00+09:00'));
const before = '2026-11-18T19:00:00+09:00';
assert.equal((await run(before, true)).confirmed, 3);
assert.equal(rows.length, 0, '미리보기는 노션을 변경하지 않음');
for (let i = 0; i < 3; i++) await run(before);
assert.equal(rows.length, 16);
assert.deepEqual(row('a', 1).properties['모임 연결'].relation, [{ id: schedules[0].id }]);
assert.deepEqual(row('c', 1).properties['모임 연결'].relation, []);
assert.equal(row('c', 2).properties['모임 날짜'].date, null, '미정 그룹에는 회차 날짜를 넣지 않음');
assert.equal(Date.parse(row('a', 2).properties['사전 질문 안내 예정'].date.start), Date.parse('2026-12-27T19:00:00+09:00'));
row('a', 1).properties['회차 후기 요청'] = { checkbox: true };
row('b', 1).properties['회차 후기 요청'] = { checkbox: true };
await run('2026-12-20T14:59:59+09:00');
assert.equal(notices.length, 0);
members[1].properties['이름'] = title('시나');
await run('2026-12-20T15:00:00+09:00');
await run('2026-12-21T19:00:00+09:00');
assert.doesNotMatch(notices[0].body, /시나/);
members[1].properties['이름'] = title('나 회원');
assert.equal(notices.length, 1, '9번은 일요일 15시에만 알림');
assert.match(notices[0].body, /1월 3일.*membership\/talk\/1\/2/);
const questionNotices = () => notices.filter(mail => mail.subject.includes('2회차 사전 질문 안내'));
await run('2026-12-27T18:59:59+09:00');
assert.equal(questionNotices().length, 0);
await run('2026-12-27T19:00:00+09:00');
assert.match(questionNotices()[0].body, /membership\/talk\/1\/3/);
const secondBody = questionNotices()[0].body;
assert.match(secondBody, /1월 8일.*오후 3:00 READ ME 모임에서 《미움받을 용기》를/);
assert.match(secondBody, /2주차 실천과 기록은 1월 3일.*밤 11시 59분까지.*\n.*membership\/talk\/1\/2/);
assert.match(secondBody, /my#my-confirmed-group/);
assert.doesNotMatch(secondBody, /일주일 뒤|첫 모임|program-guide|모임에서는 미리|준비는 끝/);
await run('2027-01-03T23:59:59+09:00', true, body => assert.match(body, /2주차 실천과 기록은/));
await run('2027-01-04T00:00:00+09:00', true, body => {
  assert.match(body, /미움받을 용기/);
  assert.doesNotMatch(body, /2주차 실천과 기록은/);
});
await run('2027-01-01T19:00:00+09:00');
assert.equal(questionNotices().length, 1, '기존 안내일에는 같은 사전 질문 알림을 다시 보내지 않음');
notices.length = 0;
await run(cutoff);
assert.equal(notices.length, 1);
assert.match(notices[0].body, /가 회원님 내 모임 장소/);
assert.doesNotMatch(notices[0].body, /다 회원/);
assert.match(notices[0].body, /나 회원[\s\S]*작성 여부를 확인/);
assert.doesNotMatch(notices[0].body, /\/membership\/talk\/1\/3/);
await run(cutoff);
assert.equal(notices.length, 1, '같은 확인 요청은 반복하지 않음');
row('b', 2).properties['사전 질문 작성 확인'] = option('미작성');
answered = false;
failMail = true;
await assert.rejects(run(cutoff), /메일 일시 실패/);
failMail = false;
await run(cutoff);
assert.equal(notices.length, 2);
assert.match(notices[1].body, /나 회원[\s\S]*직접 보내고/);
assert.match(notices[1].body, /\/membership\/talk\/1\/3/);
assert.doesNotMatch(notices[1].body, /가 회원/);
row('a', 2).properties['사전 질문 마감 알림'] = { checkbox: true };
await run(cutoff);
assert.equal(notices.length, 2, '완료 체크 이후에는 재알림하지 않음');
schedules[0].properties['2회차'] = date('2027-01-15');
await run(before);
assert.equal(Date.parse(row('a', 2).properties['사전 질문 안내 예정'].date.start), Date.parse('2027-01-08T19:00:00+09:00'));
assert.equal(row('a', 2).properties['사전 질문 마감 알림'].checkbox, true, '일정 정정은 직접 한 체크를 보존');
assert.match(readText(row('c', 2).properties['운영 메모']), /확인 필요/);

const reviewNotices = () => notices.filter(mail => /후기 요청/.test(mail.subject));
const midpointDue = '2027-01-25T19:00:00+09:00';
for (const round of [1, 3, 4]) {
  assert.equal(row('a', round).properties['회차 후기 요청 예정'].date, null);
}
assert.equal(Date.parse(row('a', 2).properties['회차 후기 요청 예정'].date.start), Date.parse(midpointDue));
row('a', 2).properties['실천·기록 작성 확인'] = option('작성');
members[1].properties['2회 출석'] = option('결석');
await run('2027-01-15T18:00:00+09:00');
await run('2027-01-25T18:59:00+09:00');
assert.equal(reviewNotices().length, 0, '모임 직후나 기록 마감 다음 날 19시 전에는 후기를 요청하지 않음');
await run(midpointDue);
assert.equal(reviewNotices().length, 1);
assert.match(reviewNotices()[0].subject, /4주차 중간 후기 요청/);
assert.match(reviewNotices()[0].body, /\/membership\/review\?event=session&session=2&period=midpoint/);
assert.match(reviewNotices()[0].body, /나 회원/, '오프라인 결석자도 중간 후기 대상');
await run(midpointDue);
assert.equal(reviewNotices().length, 1, '중간 후기 알림을 중복 발송하지 않음');
await run('2027-02-15T18:59:00+09:00');
assert.equal(reviewNotices().length, 1);
await run('2027-02-15T19:00:00+09:00');
assert.equal(reviewNotices().length, 2);
assert.match(reviewNotices()[1].subject, /전체 후기 요청/);
assert.match(reviewNotices()[1].body, /\/membership\/review\?event=cohort/);
members[0].properties['첫 모임 준비 안내 완료 (7번)'] = { checkbox: true };
members[1].properties['역할'] = option('가이드');
const firstNoticeCount = notices.length;
await run('2026-12-11T18:59:00+09:00');
assert.equal(notices.length, firstNoticeCount);
await run('2026-12-11T19:00:00+09:00');
assert.equal(notices.length, firstNoticeCount + 1);
assert.match(notices.at(-1).body, /《관계의 언어》를[\s\S]*첫 모임이[\s\S]*program-guide/);
assert.doesNotMatch(notices.at(-1).body, /주차 실천과 기록은|일주일 뒤/);
let agenda;
await run('2026-12-11T09:00:00+09:00', true, value => { agenda = value; });
assert.match(agenda, /사전 질문 안내 \(가 회원, 나 회원\)[\s\S]*2\. 나 회원[\s\S]*가이드님도 함께/);
assert.equal(agenda.match(/가이드님도 함께/g)?.length, 1);
await run('2026-12-17T09:00:00+09:00', true, value => { agenda = value; });
assert.equal(agenda.match(/모임 전날 안내 \(가 회원, 나 회원\)/g)?.length, 1);
members[1].properties['이름'] = title('이신아');
members[1].properties['역할'] = option('운영자');
await run('2026-12-17T09:00:00+09:00', true, value => { agenda = value; });
assert.doesNotMatch(agenda, /이신아/);
assert.match(agenda, /모임 전날 안내 \(가 회원\)/);
members[1].properties['이름'] = title('나 회원');
members[1].properties['역할'] = option('가이드');
await run('2026-12-20T09:00:00+09:00', true, value => { agenda = value; });
assert.match(agenda, /실천과 기록 안내 \(가 회원, 나 회원\)/);
assert.doesNotMatch(agenda, /가이드님도 함께/);
await run('2027-02-15T09:00:00+09:00', true, value => { agenda = value; });
assert.match(agenda, /기수 마무리[\s\S]*오늘 · .*전체 후기 요청/);
assert.match(notices.at(-1).body, /가 회원님/);
assert.match(notices.at(-1).body, /12월 16일.*1주차/);
assert.match(notices.at(-1).body, /membership\/talk\/1\/1/);
assert.doesNotMatch(notices.at(-1).body, /확인 필요/);
const [memberDraft, guideDraft] = notices.at(-1).body.split('────────');
assert.doesNotMatch(memberDraft, /가이드님도 함께/);
assert.match(guideDraft, /나 회원님[\s\S]*가이드님도 함께 사전 질문에 답해 주시고/);
await run('2026-12-11T19:00:00+09:00');
assert.equal(notices.length, firstNoticeCount + 1);
console.log('기수 운영 검증 통과 · 1회차 8번 발송 대상과 시각, 7번과 독립 집계, 재시도와 중복 방지');
const applicant = members[2];
applicant.url = 'https://notion.invalid/member-c';
Object.assign(applicant.properties, { '회비 납부': option('납부'), '가입 신청서 링크 발송 (4-2번)': { checkbox: true }, '신청서 제출 기한': date('2026-12-05') });
const daily = async (day, preview = true) => {
  await run(day + 'T09:00:00+09:00', preview, value => { agenda = value; });
  return agenda;
};
assert.match(await daily('2026-12-04'), /다 회원 · 모임 미정\n신청서 제출 대기 · 2026-12-05 확인 예정/);
assert.match(await daily('2026-12-05'), /제출 기한 당일[\s\S]*notion.invalid\/member-c/);
applicants.push({ name: '다 회원', status: 'pending', group_id: 1 });
assert.match(await daily('2026-12-05'), /신청서 접수 · 금요일 · 정원을 확인한 뒤 승인/);
applicants[0].status = 'approved';
assert.match(await daily('2026-12-05'), /승인 완료 · 금요일/);
applicant.properties['웹 가입 링크 발송 (6번)'] = { checkbox: true };
assert.doesNotMatch(await daily('2026-12-05'), /승인 완료 · 금요일/);
applicant.properties['회비 납부'] = option('미납');
applicant.properties['입금 기한'] = date('2026-12-06');
assert.match(await daily('2026-12-05'), /미입금인 경우에만/);
applicant.properties['회비 납부'] = option('납부');
assert.doesNotMatch(await daily('2026-12-05'), /미입금인 경우에만/);
Object.assign(members[0].properties, { '참여 상태': option('확정'), '회비 납부': option('납부'), '웹 가입 완료 (6번 후)': { checkbox: true } });
const nickname = { name: '별', status: 'approved', group_id: 1 };
applicants.push(nickname);
assert.doesNotMatch(await daily('2026-12-05'), /별 · 승인 완료/);
nickname.group_id = 2;
assert.match(await daily('2026-12-05'), /별 · 승인 완료/);
nickname.group_id = 1;
nickname.status = 'pending';
assert.match(await daily('2026-12-05'), /별 · 신청서 접수/);
applicants.pop();
row('a', 1).properties['사전 질문 안내'] = { checkbox: true };
venue = '장소 이름만';
await daily('2026-12-11', false);
assert.match(agenda, /가이드 접근 확인 · 나 회원/);
assert.match(agenda, /장소 예약 확인/);
assert.ok(!staffTasks.some(t => t.id.includes('발제문 초안 확인')));
const prep = staffTasks.find(t => t.id.includes('금요일:1:') && t.id.endsWith('장소 예약 확인'));
prep.properties['상태'] = { select: { name: '완료' } };
schedules[0].properties['장소'] = text('새 금요 장소');
await daily('2026-12-12', false);
assert.match(agenda, /변경 안내 확인 · 운영 장소 · 모임 장소 → 새 금요 장소[\s\S]*기존 안내 대상\(가 회원\)/);
assert.doesNotMatch(agenda, /발제문 초안 확인/);
assert.doesNotMatch(agenda.split('토요일 모임')[0], /장소 예약 확인/);
const change = staffTasks.find(t => t.id.includes(':change:'));
change.properties['상태'] = { select: { name: '완료' } };
await daily('2026-12-13', false);
assert.ok(!agenda.includes(change.url), '완료한 회차의 변경 안내만 제외');
await daily('2026-12-16', false);
const post = staffTasks.find(t => t.id.includes('금요일:1:') && t.id.endsWith('장소 게시'));
assert.equal(post.properties['상태'].select.name, '대기');
assert.match(agenda, /확정 장소와 주소를 게시/);
venue = '모임 공간\n테스트 주소';
answered = true;
await run('2026-12-16T10:00:00+09:00', false, undefined, true);
assert.equal(post.properties['상태'].select.name, '완료', '오전 메일 이후 주소를 등록해도 다음 점검에서 완료');
const complete = await daily('2026-12-16', false);
assert.match(complete, /대상별 문자 초안[\s\S]*오늘 · 8-1번[\s\S]*가 회원 · 장소 안내/);
assert.doesNotMatch(complete, /변경 안내 확인 · 회원 화면 장소/, '처음 주소를 게시할 때 변경 안내를 만들지 않음');
assert.match(complete, /변경 안내 확인 · 운영 장소/, '다른 회차에 남은 변경 안내는 보존');
venue = '다른 모임 공간\n다른 주소';
assert.match(await daily('2026-12-16'), /변경 안내 확인 · 회원 화면 장소 · 모임 공간\n테스트 주소 → 다른 모임 공간\n다른 주소/);
venue = '모임 공간\n테스트 주소';
assert.equal(post.properties['상태'].select.name, '완료');
assert.doesNotMatch(complete.split('토요일 모임')[0], /장소 게시|오늘 밤 11시 59분|자기소개도 함께|\n{3}/);
answered = false;
introduced = false;
assert.match(await daily('2026-12-16'), /오늘 밤 11시 59분[\s\S]*자기소개도 함께/);
members[1].properties['닉네임'] = text('별');
assert.doesNotMatch(await daily('2026-12-16'), /자기소개도 함께/, '닉네임이 겹치면 작성 상태를 추정하지 않음');
delete members[1].properties['닉네임'];
const tomorrow = await daily('2026-12-17');
assert.match(tomorrow, /발송 이력을 확인하세요[\s\S]*대상별 문자 초안[\s\S]*오늘 · 8-2번/);
assert.doesNotMatch(tomorrow.split('대상별 문자 초안')[1], /이전 미확인/);
assert.doesNotMatch(tomorrow, /전날 준비|등록 장소 ·/);
assert.match(tomorrow, /모임 공간\n테스트 주소 관계의 언어/);
venues.push({ cohort: '1기', round: 1, month: 12, day: 18, weekday: '금', name: '새 공간', address: '새 주소' });
const blocked = await daily('2026-12-17');
assert.match(blocked, /장소 확인 후 안내 문자를 준비해 주세요/);
assert.doesNotMatch(blocked, /모임 공간\n테스트 주소 관계의 언어/);
venues.push({ ...venues[0], name: '다른 공간' });
assert.match(await daily('2026-12-17'), /모임별 날짜·요일과 장소명·주소를 확인/);
venues.length = 0;
assert.doesNotMatch(tomorrow, /확인 필요: 장소·주소/);
console.log('회원별 기한·승인, 모임 연결 사유, 준비 완료 제외, 변경 안내와 완료 저장 재조회 통과');
