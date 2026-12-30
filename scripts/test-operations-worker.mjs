import assert from 'node:assert/strict';
import { visits } from '../supabase/functions/operations-worker/ga4.mjs';
import { goalSummary, recruitment } from '../supabase/functions/operations-worker/recruitment.mjs';
import { dailySummary } from '../supabase/functions/operations-worker/notion-agenda.mjs';
import { emailHtml } from '../supabase/functions/operations-worker/email-html.mjs';

{
  const task = (id, outcome) => ({properties:{
    '예약 ID':{rich_text:[{plain_text:id}]}, '인터뷰 결과':{select:{name:outcome}},
    '입금 확인':{checkbox:true}, '참여자 이름':{title:[{plain_text:'원문제외'}]}
  }});
  const members = ['가','나','다','라','마'].map((id,i)=>({id,properties:{
    '이름':{title:[{plain_text:id}]}, '참여 상태':{select:{name:'확정'}}, '역할':{select:{name:i===4?'가이드':'회원'}},
    '회비 납부':{select:{name:'납부'}},'웹 가입 완료':{checkbox:true}
  }}));
  const rosters = new Map([['1기',{members, applications:[{name:'다',status:'approved',returning:true}]}]]);
  const roster = { members:structuredClone(members), groups:[] };
  roster.members[0].properties['회비 납부'].select.name='미납';
  roster.members[1].properties['참여 상태'].select.name='불참';
  assert.match(goalSummary(roster,10), /납부 2명 · 목표 10명 · 달성률 20\.0% · 목표까지 8명/);
  assert.match(goalSummary(roster,10), /그룹 등록 전/);
  assert.match(goalSummary(roster,2), /목표 달성/);
  assert.match(goalSummary(roster,1), /목표 초과 1명/);
  assert.match(goalSummary(roster), /달성률 산출 보류/);
  assert.match(goalSummary(null,10), /명단 미확인/);
  roster.groups.push({id:'a',reserved_count:4,talk_meetings:[{starts_at:'2027-02-05T10:30:00Z'}]});
  assert.match(goalSummary(roster), /목표 6명 · 달성률 33\.3%[\s\S]*19:30 · 4\/6석 · 잔여 2석/);
  const period = {opens:'2026-12-22',closes:'2027-02-28'};
  const outlook = (day, target = 20) => goalSummary(roster,target,period,day);
  assert.match(outlook('2026-12-21'), /모집 시작 예정/);
  assert.match(outlook('2026-12-25'), /7일 미만/);
  assert.match(outlook('2027-01-01'), /입금일 확인 필요/);
  assert.match(outlook('2027-02-28'), /오늘 18명 추가 필요/);
  assert.match(outlook('2027-03-01'), /모집 종료/);
  assert.match(goalSummary({members:[]},20,period,'2026-12-30'), /D-60 · 주당 평균 2.3명 필요.*\n.*판단 보류/);
  assert.match(goalSummary({members:[]},20,period,'2027-01-10'), /위험 · 마감 예상 0명/);
  assert.match(goalSummary(roster,20,null,'2027-01-10'), /모집 기간 미확인/);
  roster.members[2].properties['입금일']={date:{start:'2027-01-02T15:00:00Z'}};
  roster.members[3].properties['입금일']={date:{start:'2027-01-09'}};
  assert.match(outlook('2027-01-10',16), /순항 · 마감 예상 16명 · 목표 달성 예상일 2027-02-28/);
  assert.match(outlook('2027-01-11'), /신규 납부 1명 · 🔴 위험/);
  assert.match(outlook('2027-01-09'), /신규 납부 1명/);
  rosters.set('2기', {...roster, applications:[]});
  const rows = [task('a','합격'),task('b','초대'),task('c','보류'),task('d','합격'),task('d','미선정')];
  for (const [who,source] of [['가','지인'],['나','지인 소개'],['다','지인']]) {
    rows.push({properties:{'구분':{select:{name:'참여자'}},'참여자 이름':{title:[{plain_text:who}]},
      '유입 경로':{select:{name:source}},'인터뷰 결과':{select:{name:'합격'}},'입금 확인':{checkbox:true}}});
  }
  const report = await recruitment(async () => rows,
    async (path,method,{p_cohort,p_checks} = {}) => {
      if (path.startsWith('reapply_settings?')) return [period];
      assert.equal(path,'rpc/operations_recruitment_funnel');
      assert.deepEqual(p_checks.a,{attended:true,passed:true,paid:true});
      assert.deepEqual(p_checks.b,p_checks.a);
      assert.equal(p_checks.c.attended,false);
      assert.equal(p_checks.d,undefined);
      if (p_cohort === '2기') throw Error('원문제외');
      return {booked:4,cancelled:1,absent:1,missing:1,attended:2,passed:2,paid:1,paid_after_pass:1,
        applied:1,applied_after_payment:1,approved:1,joined:0,unlinked_apps:1};
    }, rosters, '2027-01-10');
  assert.match(report,/신규 납부 2명 · 🟡 주의 · 마감 예상 16명/);
  assert.match(report,/홍보 제안/);
  assert.match(report,/확정 회원 4명 · 지인 1명 .*일반 모집 1명 .*재참여 1명 .*경로 미확인 1명/);
  assert.match(report,/일반 모집 결과 기록 1건 · 통과 100\.0%/);
  assert.match(report,/입금률 산출 보류/);
  assert.match(report,/승인 후 웹 가입 0\.0%/);
  assert.match(report,/2기 · 모집 전환율 미확인/);
  assert.match(report,/2기 모집 목표 · 확정 및 납부 2명 · 목표 20명 · 달성률 10\.0% · 목표까지 18명/);
  assert.doesNotMatch(report,/원문제외/);
}

{
  const env = { OPS_GA4_REFRESH_TOKEN: 'test' };
  const mock = async (url, options) => {
    if (url.endsWith('/token')) return Response.json({ access_token: 'test', scope: 'https://www.googleapis.com/auth/analytics.readonly' });
    const { requests } = JSON.parse(options.body);
    if (requests[0].dimensions) {
      assert.deepEqual(requests[2].dimensions.map(d => d.name), ['sessionSource','sessionManualAdContent','eventName']);
      assert.deepEqual(requests[1].dateRanges,requests[3].dateRanges);
      const row = (value,...values) => ({dimensionValues:values.map(value=>({value})),metricValues:[{value}]});
      const report = (...rows) => ({rows, metricHeaders:[{}],rowCount:rows.length});
      return Response.json({reports:[
        report(row('1','instagram','bio'),row('1','instagram','story1'),row('1','everytime','post1')),
        report(row('3','원문 노출 금지','원문 노출 금지')),
        report(row('1','instagram','story1','generate_lead')),
        report(row('1','원문 노출 금지','비공개','interview_apply_click'))
      ]});
    }
    assert.equal(requests.length, 4);
    const total = { rows: [{ metricValues: ['2','3','5'].map(value => ({ value })) }] };
    assert.deepEqual(requests[3].metrics.map(m=>m.name), ['eventCount','totalUsers']);
    const events = { metricHeaders: [{},{}], rows: [{dimensionValues:[{value:'generate_lead'}],metricValues:[{value:'2'},{value:'1'}]}] };
    return Response.json({ reports: [total, total, events, {}] });
  };
  const stats = await visits('2027-01-03', env, mock);
  assert.equal(stats.monthly, '');
  const first = await visits('2027-01-01', env, mock);
  assert.equal(first.weekly, '');
  assert.match(first.monthly, /^2026-12-01 ~ 2026-12-31 .*부분 집계/);
  assert.match(first.monthly, /2026-11-01 ~ 2026-11-30 측정 시작 전/);
  const leap = await visits('2028-03-01', env, mock);
  assert.match(leap.monthly, /2028-02-01 ~ 2028-02-29/);
  const both = await visits('2027-08-01', env, mock);
  assert.match(both.weekly, /2027-07-25 ~ 2027-07-31/);
  assert.match(both.monthly, /2027-07-01 ~ 2027-07-31/);
  assert.match(both.monthly, /2027-06-01 ~ 2027-06-30/);
  const combined = dailySummary('2027-08-01', {overview:'오늘의 운영 요약\n주간 방문 · '+both.weekly+'\n월간 홍보 성과 · '+both.monthly, tasks:[], future:[]});
  assert.match(emailHtml(combined), /주간 방문[\s\S]*월간 홍보 성과[\s\S]*인스타그램 스토리/);
  const partial = await visits('2027-08-01', env, (url,o) =>
    String(o.body).includes('2027-06-01') ? Promise.reject(Error()) : mock(url,o));
  assert.match(partial.monthly, /미확인/);
  assert.match(partial.weekly, /인스타그램 프로필/);
  assert.match(stats.weekly, /^2026-12-27 ~ 2027-01-02/);
  assert.match(stats.weekly, /방문자 2명 · 방문 3회 · 조회 5회/);
  assert.match(stats.weekly, /클릭 0회 · 예약 성공 2회 · 방문자 예약 전환율 50.0% \(1\/2명\).*부분 집계/);
  assert.match(stats.weekly, /측정 시작 전/);
  assert.match(stats.weekly, /인스타그램 프로필 · 1 \/ 0 \/ 0/);
  assert.match(stats.weekly, /인스타그램 스토리 · 1 \/ 0 \/ 1/);
  assert.match(stats.weekly, /에브리타임 · 1 \/ 0 \/ 0/);
  const later = await visits('2027-01-17', env, mock);
  assert.match(later.weekly, /기타 출처 · 3 \/ 1 \/ 0/);
  assert.doesNotMatch(later.weekly, /원문 노출 금지|비공개/);
  const overview = '오늘의 운영 요약\n주간 방문 · ' + later.weekly;
  const html = emailHtml(dailySummary('2027-01-17', {overview, tasks:[], future:[]}));
  assert.ok(html.includes('인스타그램 스토리 · 1 / 0 / 1') && html.includes('기타 출처 · 3 / 1 / 0'));
  assert.doesNotMatch(html, /원문 노출 금지|비공개/);
  const fallback = await visits('2027-01-03', env, (url,o) =>
    !url.endsWith('/token') && JSON.parse(o.body).requests[0].dimensions ? Promise.reject(Error()) : mock(url,o));
  assert.match(fallback.weekly, /예약 성공 2회.*\n채널별 집계 미확인/);
  assert.match(later.weekly, /전환율 산출 불가/);
  let calls = 0;
  assert.deepEqual(await visits('2026-12-30', env, async () => { calls++; }),{weekly:'',monthly:''});
  assert.equal(calls,0);
  assert.match((await visits('2027-01-03', env, async () => { throw Error(); })).weekly, /미확인/);
}
import { taskLabel } from '../supabase/functions/operations-worker/briefing.mjs';
import { first, second } from '../supabase/functions/operations-worker/cohorts.mjs';
import { createWorker } from '../supabase/functions/operations-worker/worker.mjs';
import { notionAgenda } from '../supabase/functions/operations-worker/notion-agenda.mjs';
import { BOARD, TASKS, MEMBERS, LEDGER, text, title } from '../supabase/functions/operations-worker/domain.mjs';
import { finances } from '../supabase/functions/operations-worker/finance.mjs';

{
  const row = (type, amount, category, id) => ({properties:{
    '기수':{number:1}, '확인 상태':{select:{name:'확인 완료'}}, '금액':{number:amount},
    '내역':title('1회차 원문비공개'), '구분':{select:{name:type}}, '지출 카테고리':{select:{name:category}},
    '회원':{relation:id ? [{id}] : []}
  }});
  const members = Array.from({length:10},(_,i)=>({id:'m'+i,properties:{
    '역할':{select:{name:'회원'}}, '참여 상태':{select:{name:'확정'}}, '회비 납부':{select:{name:'납부'}}
  }}));
  const rows = members.map((m,i)=>row('수입',i===0?10000:i===1?40000:60000,null,m.id));
  rows.push(row('지출',60000,'대관료'),row('지출',45000,'대관료'),row('지출',17310,'간식비'),row('지출',4250,'준비물비'));
  const check = () => finances(async()=>rows,new Map([['1기',{members}]]));
  const report = await check();
  assert.match(report.weekly,/잔액 403,440원/);
  assert.doesNotMatch(report.weekly,/간식비|손익분기점/);
  assert.match(report.monthly,/평균 회비 53,000원 · 지출 12,656원/);
  assert.match(report.monthly,/예상 잔액 88,440원 · 수입 대비 16.7%[\s\S]*손익분기점 약 9명 · 추가 0명/);
  assert.doesNotMatch(report.monthly,/원문비공개/);
  rows.push(row('환불',100000));
  assert.match((await check()).monthly,/예상 잔액 -11,560원[\s\S]*추가 1명 필요/);
  rows.push(row('지출',1000));
  assert.match((await check()).monthly,/미분류 1,000원[\s\S]*예상 손익 보류/);
  rows.at(-1).properties['확인 상태'].select.name='확인 필요';
  assert.match((await check()).weekly,/잔액 303,440원 · 확인 필요 1건 제외/);
  assert.match((await finances(async()=>{throw Error('원문비공개')})).weekly,/집계 실패/);
}
import { manualMessageDocument } from './fixtures/manual-message-document.mjs';
import { interviewDocumentChange } from '../supabase/functions/operations-worker/interview-document.mjs';
assert.notEqual(first.interviewDocumentId, second.interviewDocumentId);

let disposalCount = 3;
assert.equal(taskLabel('2회차 금요일 모임 장소 대관 및 예약 확인'), '2회차 금요일 모임 장소 대관 및 예약 확인');
assert.doesNotMatch(taskLabel('가상회원 · 010-0000-0000 입금 확인 https://example.org/private'), /가상회원|010|private/);
assert.ok(!first.sources.facilitation, '토의 중 진행 항목은 운영 메일에서 조회하지 않음');
function interviewRow(startIndex, value, isHeading = false) {
  return { startIndex, endIndex: startIndex + value.length, paragraph: { paragraphStyle: { namedStyleType: isHeading ? 'HEADING_1' : 'NORMAL_TEXT' }, elements: [{ textRun: { content: value, textStyle: {} } }] } };
}
const templateTitle = interviewRow(1, '인터뷰 진행 템플릿\n', true);
templateTitle.paragraph.paragraphStyle.headingId = 'template-heading';
const templateBody = interviewRow(templateTitle.endIndex, '안녕하세요, ~님!\n');
const interviewDoc = { revisionId: 'revision', body: { content: [templateTitle, templateBody] } };
{
  const sample = { id: 'sample', name: '양해나', status: 'booked', interview_slots: { starts_at: '2026-12-12T07:00:00Z' } };
  const change = interviewDocumentChange(interviewDoc, sample);
  const headingStyle = change.requests.find(request => request.updateParagraphStyle).updateParagraphStyle;
  assert.deepEqual(headingStyle.paragraphStyle, { namedStyleType: 'HEADING_1' });
  assert.equal(headingStyle.fields, 'namedStyleType');
  assert.equal(templateTitle.paragraph.paragraphStyle.headingId, 'template-heading');
  assert.match(change.requests[0].insertText.text, /2026-12-12_양해나 \(년생\)\n안녕하세요, 해나님!/);
  const row = interviewRow(templateBody.endIndex, '2026-12-12_양해나 (년생)\n', true);
  const following = interviewRow(row.endIndex, '다음 기록\n', true);
  const doc = { body: { content: [templateTitle, templateBody, row, following] },
    namedRanges: { readme_booking_sample: { namedRanges: [{ namedRangeId: 'marker', ranges: [{ startIndex: row.startIndex + 10, endIndex: row.startIndex + 11 }] }] } } };
  assert.deepEqual(interviewDocumentChange(doc, sample).requests, []);
  sample.interview_slots.starts_at = '2026-12-14T07:00:00Z';
  assert.equal(interviewDocumentChange(doc, sample).requests[1].insertText.text, '2026-12-14');
  sample.status = 'cancelled';
  assert.deepEqual(interviewDocumentChange(doc, sample).requests[1].deleteContentRange.range, { startIndex: row.startIndex, endIndex: following.startIndex });
  const last = { ...doc, body: { content: [interviewRow(row.startIndex - 1, '\n'), row, interviewRow(row.endIndex, '기록\n')] } };
  assert.equal(interviewDocumentChange(last, sample).requests[1].deleteContentRange.range.startIndex, row.startIndex - 1);
  assert.deepEqual(interviewDocumentChange(interviewDoc, sample).requests, []);
}

// 현황판 본문과 예전 할 일에 남은 체크가 회원 명단의 실제 완료보다 앞서지 않습니다.
{
  const members = ['가', '나', '다'].map((name, i) => ({ id: name, properties: {
    '이름': title(name), '웹 가입 완료 (6번 후)': { checkbox: i < 2 }, '첫 모임 준비 안내 완료 (7번)': { checkbox: i === 0 }
  } }));
  const tasks = members.map(m => ({ id: 'task' + m.id, properties: {
    '참여자 이름': title(m.id), '회원': { relation: [{ id: m.id }] }, '기존 할 일': text('1기 가입 신청서 제출 여부 확인'), '기한': { date: { start: '2026-12-07' } }
  } }));
  const board = { id: '42daf476-cad5-8113-a800-dc22ff1c049d', properties: { '할 일': title('7번 전달'), '목표 마감일': { date: { start: '2026-12-07' } } } };
  const report = await notionAgenda({ day: '2026-12-10',
    query: async id => id === MEMBERS ? members : id === TASKS ? tasks : id.startsWith('42baf476-cad5-816a') ? [board] : [],
    notion: async path => ({ markdown: path.includes(board.id) ? members.map(m => '- [ ] ' + m.id + ' · 해당 모임 7번 발송').join('\n') : '' })
  });
  assert.match(report.text, /신청서 제출 여부 확인 \(다\)/);
  assert.doesNotMatch(report.text, /가 · 해당 모임 7번 발송|신청서 제출 여부 확인 \([^)]*[가나]/);
  for (const member of ['나', '다']) assert.ok(report.text.includes(member + ' · 해당 모임 7번 발송'));
}

// 외부 쓰기 없이 HTTP 경계에서 반복 실행과 예약 변경을 검증합니다.
{
  const day = '2026-12-11';
  const board = { id: '42baf476-cad5-810f-abf6-f5ea09d698c3', properties: { '할 일': title('[8번] 공통 안내'), '목표 마감일': { date: { start: day } } } };
  const member = { id: 'member', properties: { '이름': title('회원'), '역할': { select: { name: '회원' } }, '참여 상태': { select: { name: '확정' } } } };
  const session = { id: 'round', properties: { '회원': { relation: [{ id: member.id }] }, '회차': { number: 1 }, '사전 질문 안내 예정': { date: { start: day } } } };
  const report = () => notionAgenda({ day, query: async id => id === MEMBERS ? [member] : id.startsWith('41caf476') ? [session] : id.startsWith('42baf476-cad5-816a') ? [board] : [], notion: async () => ({ markdown: '' }) });
  assert.doesNotMatch((await report()).text, /공통 안내/);
  session.properties['사전 질문 안내 예정'].date.start = '2026-12-12';
  const next = await report();
  assert.match(next.text, /공통 안내/);
  assert.match(next.text, /사전 질문 안내 \(회원\)/);
  member.properties['정규 모임 안내 제외'] = { checkbox: true };
  assert.doesNotMatch((await report()).text, /사전 질문 안내 \(회원\)/);
  delete member.properties['정규 모임 안내 제외'];
  member.properties['역할'].select.name = '가이드';
  session.properties['실천과 기록 안내 예정'] = { date: { start: '2026-12-12' } };
  assert.match((await report()).text, /실천과 기록 안내/);
  member.properties['역할'].select.name = '운영자';
  assert.doesNotMatch((await report()).text, /실천과 기록 안내/);
}

const states = new Map(), pages = new Map(), emails = [];
// 현황판과 회원별 발송 기록이 겹쳐도 한 번만 안내하고, 다른 모임의 업무는 남깁니다.
{
  const day = '2026-12-17';
  const member = { id: 'one', properties: { '이름': title('테스트'), '역할': { select: { name: '회원' } }, '참여 상태': { select: { name: '확정' } } } };
  const session = { id: 'session', properties: {
    '회원': { relation: [{ id: member.id }] }, '모임': text('토요일'), '회차': { number: 1 },
    '사전 질문 마감 알림 예정': { date: { start: day } }, '실천과 기록 안내 예정': { date: { start: '2026-12-21' } }
  } };
  const board = [['[8-1번] 토요일 마감 문자', day], ['[8-1번] 금요일 마감 문자', day],
    ['[9번] 공통 안내', '2026-12-21'], ['1회차 아웃풋 질문 작성', '2026-12-22']].map(([task, start], i) => ({
    id: 'task' + i, url: 'https://notion.invalid/task' + i, properties: { '할 일': title(task), '목표 마감일': { date: { start } } }
  }));
  const meetings = { tasks: ['오늘 문자 1건'], drafts: ['대상별 문자 초안', '테스트님 안녕하세요'], coveredSteps: new Set(), covered: new Set(['session:사전 질문 마감 알림']) };
  const report = await notionAgenda({ day, meetings, query: async id => id === MEMBERS ? [member] : id === BOARD ? board : id.startsWith('41caf476') ? [session] : [], notion: async () => ({ markdown: '' }) });
  assert.match(report.text, /지금 할 일.*오늘 마감.*금요일 마감 문자.*추가 확인.*일정 확인.*대상별 문자 초안.*task0.*다음 7일 일정.*실천과 기록 안내/s);
  assert.doesNotMatch(report.text, /토요일 마감 문자|사전 질문 마감 알림|공통 안내|기한 미정/);
}
const paidMembers = [], ledgerRows = [];
const meetingSchedules = [];
const webGroups = [];
let failChangeMail = false;
let failDaily = false;
const nextTables = new Map([second.tasks, second.members, second.board, second.schedule, ...second.rounds].map(id => [id, []]));
const nextPayments = [], nextApplications = [];
let failNextSchedule = false;
const progressMember = { id: 'member-progress', properties: { '이름': title('이서진'), '웹 가입 완료': { checkbox: false }, '멤버 소개 작성 완료': { checkbox: false } } };
const confirmations = [], createdMembers = [];
const progressProfile = { name: '오월(이서진)', joined: true, introduced: false };
let locked = false, failNotion = false;
const booking = { cohort: '1기', id: '00000000-0000-4000-8000-000000000001', name: '테스트', status: 'booked', management_token: 'test', updated_at: '2026-11-12T20:00:00Z', interview_slots: { starts_at: '2026-11-12T23:00:00Z' } };
const now = Date.parse('2026-11-12T22:00:00Z');
const env = { SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test', OPS_NOTION_TOKEN: 'test', OPS_RESEND_API_KEY: 'test', OPS_MAIL_FROM: 'test@example.com', OPS_MAIL_TO: 'test@example.com', OPS_START_AT: '2026-11-12T00:00:00Z' };
Object.assign(env, { OPS_GOOGLE_CLIENT_ID: 'test', OPS_GOOGLE_CLIENT_SECRET: 'test', OPS_GOOGLE_REFRESH_TOKEN: 'test' });
env.OPS_INTERVIEW_GOOGLE_REFRESH_TOKEN = 'test-interview';
let venueLines = [];
let documentSuffix = '', documentReads = 0, documentFails = false;
async function mock(url, options = {}) {
  if (url.includes('oauth2.googleapis.com')) return Response.json({ access_token: 'test', scope: 'https://www.googleapis.com/auth/drive.file' });
  if ([first, second].some(c => url.includes(c.interviewDocumentId))) {
    assert.ok(url.includes(booking.cohort === '2기' ? second.interviewDocumentId : first.interviewDocumentId));
    if (options.method === 'POST') assert.equal(JSON.parse(options.body).writeControl.requiredRevisionId, interviewDoc.revisionId);
    return Response.json(options.method === 'POST' ? {} : interviewDoc);
  }
  if (url.includes('docs.googleapis.com')) { documentReads++; return documentFails ? new Response('{}', { status: 403 }) : Response.json(manualMessageDocument(documentSuffix, venueLines)); }
  if (url.includes('www.googleapis.com/calendar')) {
    if (url.endsWith('/primary')) return Response.json({ id: 'readmebook.kr@gmail.com' });
    if (url.includes('events?iCalUID=')) return Response.json({ items: [] });
    return Response.json({ id: 'event', hangoutLink: 'https://meet.google.com/test' });
  }
  const u = new URL(url), body = options.body ? JSON.parse(options.body) : null;
  const ok = data => new Response(JSON.stringify(data), { status: 200 });
  if (u.hostname === 'db.invalid') {
    if (body?.p_cohort === '2기') return ok(u.pathname.endsWith('operations_agenda_data') ? { applications: nextApplications, groups: [] } : []);
    if (u.pathname.endsWith('operations_agenda_data')) return ok({ applications: [], groups: webGroups });
    if (u.pathname.endsWith('operations_meeting_progress')) return ok([]);
    if (u.pathname.endsWith('operations_member_progress')) return ok([progressProfile]);
    if (u.pathname.endsWith('operations_confirmations')) return ok(confirmations);
    if (u.pathname.endsWith('interview_applications')) return ok([structuredClone(booking)]);
    if (u.pathname.endsWith('operations_disposal_count')) return ok(disposalCount);
    if (u.pathname.endsWith('claim_operations_worker')) { if (locked) return ok(false); locked = true; return ok(true); }
    if (u.pathname.endsWith('operations_worker_lock')) { locked = false; return ok([]); }
    if (options.method === 'POST') { states.set(body.key, body.value); return ok([body]); }
    const key = u.searchParams.get('key').slice(3);
    return ok(states.has(key) ? [{ value: states.get(key) }] : []);
  }
  if (u.hostname === 'api.resend.com') {
    if (failDaily && body.subject.endsWith('운영 할 일')) return new Response('{}', { status: 503 });
    if (failChangeMail && body.subject.startsWith('[READ ME] 오늘 ')) return new Response('{}', { status: 503 });
    emails.push({ key: options.headers['Idempotency-Key'], body }); return ok({ id: String(emails.length) });
  }
  assert.equal(u.hostname, 'api.notion.com');
  if (failNotion) return new Response('{}', { status: 503 });
  if (u.pathname.endsWith('/markdown')) return ok({ markdown: u.pathname.includes('/6/') ? '- [ ] 현황판 하위 체크' : '<toggle>\n공통 준비\n- [ ] 본문 미완료\n- [x] 본문 완료\n</toggle>', truncated: false });
  if (u.pathname.includes('/query')) {
    const source = u.pathname.split('/').at(-2);
    if (nextTables.has(source)) {
      if (failNextSchedule && source === second.schedule) return new Response('{}', { status: 503 });
      const filter = body.filter;
      const results = nextTables.get(source).filter(({ properties: p }) => {
        if (filter?.select) return p[filter.property]?.select?.name === filter.select.equals;
        if (filter?.rich_text?.equals) return p[filter.property]?.rich_text?.[0]?.text.content === filter.rich_text.equals;
        return true;
      });
      return ok({ results, has_more: false });
    }
    const board = u.pathname.includes(BOARD);
    if (u.pathname.includes('f0ecf5eb-e1d2-4ee3-9307-cf054eb988b6')) return ok({ results: meetingSchedules, has_more: false });
    if (u.pathname.includes(MEMBERS) && !body.filter) return ok({ results: [progressMember, ...createdMembers], has_more: false });
    if (u.pathname.includes(MEMBERS) && body.filter?.property === '회비 납부') return ok({ results: paidMembers, has_more: false });
    if (u.pathname.includes(LEDGER)) {
      if (!body.filter) return ok({results:[...ledgerRows,...nextPayments],has_more:false});
      if (body.filter?.property === '구분') {
        assert.equal(body.filter.select.equals, '수입');
        return ok({ results: [...ledgerRows, ...nextPayments].filter(r => r.properties['구분']?.select?.name === '수입'), has_more: false });
      }
      assert.equal(body.filter?.property, '입금 기록 키');
      if (body.filter.rich_text.equals.includes(':cohort:2:')) return ok({ results: nextPayments.filter(row => row.properties['입금 기록 키'].rich_text[0].text.content === body.filter.rich_text.equals), has_more: false });
      return ok({ results: ledgerRows.filter(r => body.filter.rich_text.equals === `member:${r.member}:cohort:1:payment`), has_more: false });
    }
    if (!board && !u.pathname.includes(TASKS)) return ok({ results: [], has_more: false });
    const f = body.filter;
    const rows = [...pages.values()].filter(p => {
      if (p.in_trash || board !== Boolean(p.properties['할 일'])) return false;
      if (f?.rich_text?.starts_with) return p.properties[f.property]?.rich_text?.[0]?.text?.content.startsWith(f.rich_text.starts_with);
      if (f?.rich_text) return p.properties[f.property]?.rich_text?.[0]?.text?.content === f.rich_text.equals;
      return true;
    });
    if (board && !f) rows.push(...[6, 20, 21].map(d => ({ id: String(d), properties: { '할 일': title('현황판 업무 ' + d), '목표 마감일': { date: { start: '2026-11-' + String(d).padStart(2, '0') } } } })));
    return ok({ results: rows, has_more: false });
  }
  if (u.pathname.endsWith('/pages')) {
    const table = body.parent.data_source_id === LEDGER ? nextPayments : nextTables.get(body.parent.data_source_id);
    if (table) {
      const page = { id: body.parent.data_source_id + '-' + table.length, url: 'https://notion.invalid/test', properties: body.properties };
      table.push(page);
      return ok(page);
    }
    if (body.parent.data_source_id === MEMBERS) {
      const member = { id: 'confirmed', properties: body.properties };
      createdMembers.push(member);
      return ok(member);
    }
    assert.equal(body.parent.data_source_id, body.properties['할 일'] ? BOARD : TASKS);
    const id = String(pages.size + 1), page = { id, url: `https://notion.invalid/${id}`, properties: body.properties };
    pages.set(id, page); return ok(page);
  }
  const page = [...nextTables.values()].flat().find(row => u.pathname.endsWith('/' + row.id)) ??
    (u.pathname.endsWith('/member-progress') ? progressMember : pages.get(u.pathname.split('/').at(-1)));
  assert.ok(page);
  if (body?.in_trash) page.in_trash = true;
  if (options.method === 'PATCH') Object.assign(page.properties, body.properties);
  return ok(page);
}
const run = (at = now) => createWorker(env, mock)({ now: at, dryRun: false });
assert.equal((await run()).status, 'passed');
assert.equal(progressMember.properties['웹 가입 완료'].checkbox, true);
assert.equal(progressMember.properties['멤버 소개 작성 완료'].checkbox, false);
progressProfile.introduced = true;
assert.equal(emails.length, 2);
assert.ok(emails.some(mail => mail.body.subject.endsWith('예약 안내') && mail.body.text.includes('2026-11-13_테스트 기록을 추가했어요.') && mail.body.text.includes(first.interviewDocumentId)));
assert.equal(pages.size, 1);
assert.deepEqual(pages.get('1').properties['인터뷰 날짜'].date, { start: '2026-11-13T08:00:00', time_zone: 'Asia/Seoul' });
await run();
assert.equal(progressMember.properties['멤버 소개 작성 완료'].checkbox, false, '1시간이 지나기 전에는 재조회하지 않음');
assert.equal(emails.length, 2, '재실행은 같은 단계의 메일을 보내지 않음');
assert.equal(pages.size, 1, '한 사람의 체크표를 복제하지 않음');
documentSuffix = '새 원문';
await run();
assert.match(pages.get('1').properties['메시지 초안'].rich_text[0].text.content, /새 원문/);
assert.ok(documentReads >= 3, '실행마다 원문을 다시 읽음');
assert.equal(emails.length, 2, '문서 수정만으로 이미 접수된 메일을 다시 보내지 않음');
const task = pages.get('1').properties;
confirmations.push({ application_id: '17', name: booking.name, booking_id: booking.id, meeting: '금요일 19:30–22:30' });
await run();
assert.equal(createdMembers.length, 0, '입금 확인 전에는 추가하지 않음');
task['입금 확인'] = task['가입 신청서 안내 (4-2번)'] = { checkbox: true };
await run();
await run();
assert.equal(createdMembers.length, 1);
const confirmed = createdMembers[0].properties;
assert.deepEqual(confirmed['이름'], title(booking.name));
assert.equal(confirmed['모임'].select.name, confirmations[0].meeting);
assert.equal(confirmed['회비 납부'].select.name, '납부');
assert.equal(confirmed['참여 상태'].select.name, '확정');
assert.equal(confirmed['가입 신청서 링크 발송 (4-2번)'].checkbox, true);
assert.equal(confirmed['웹 가입 링크 발송 (6번)'].checkbox, false);
confirmations.length = createdMembers.length = 0;
task['30분 전 안내 (2번)'] = { checkbox: true };
states.delete('mail:booking:'+booking.id+':'+booking.updated_at+':30분 전 안내');
await run();
assert.equal(emails.length, 2, '완료 체크한 단계는 발송 이력이 없어도 알리지 않음');
booking.updated_at = '2026-11-12T21:00:00Z';
booking.interview_slots.starts_at = '2026-11-13T00:00:00Z';
pages.get('1').properties['유입 경로'] = { select: { name: '지인' } };
await run();
assert.equal(emails.length, 2, '지인은 변경된 예약 알림에서도 제외함');
pages.get('1').properties['유입 경로'] = { select: { name: '지인 소개' } };
await run();
assert.equal(pages.size, 1, '예약 변경도 같은 사람의 행을 갱신함');
assert.deepEqual(pages.get('1').properties['인터뷰 날짜'].date, { start: '2026-11-13T09:00:00', time_zone: 'Asia/Seoul' });
assert.equal(task['30분 전 안내 (2번)'].checkbox, false, '시간 변경 후 안내 체크를 초기화함');
assert.equal(emails.length, 3, '변경된 예약 안내만 새로 보냄');
booking.status = 'cancelled';
let cancelAttempts = 0;
const cancelRun = () => createWorker(env, async (url, options) => {
  if (url.includes('www.googleapis.com/calendar') && options?.method === 'PATCH') {
    if (++cancelAttempts <= 2) return new Response('{}', { status: 503 });
  }
  return mock(url, options);
})({ now, dryRun: false });
await cancelRun();
await cancelRun();
assert.equal(emails.length, 4, '취소 실패 알림은 하루 한 번');
const alert = emails.pop().body;
assert.match(alert.text, /테스트[\s\S]*2026\. 11\. 13\. (?:오전|AM) 9:00[\s\S]*일정 취소[\s\S]*Google 캘린더 요청 실패 \(HTTP 503\)/);
assert.match(alert.html, /HTTP 503/);
assert.equal(states.get('calendar-error:' + booking.id).reason, 'Google 캘린더 요청 실패 (HTTP 503)');
await cancelRun();
assert.equal(cancelAttempts, 3, '캘린더가 미완료이면 문서 취소 후에도 재시도');
assert.equal(pages.get('1').in_trash, true);
let repeatQueries = 0;
await createWorker(env, async (url, options) => {
  if (url.includes('www.googleapis.com/calendar') || (url.includes('api.notion.com') && options?.body?.includes(booking.id))) repeatQueries++;
  return mock(url, options);
})({ now, dryRun: false });
assert.equal(repeatQueries, 0, '취소가 끝난 예약은 노션과 캘린더를 다시 호출하지 않음');
await run();
assert.equal(pages.size, 1, '취소된 예약을 다시 만들지 않음');
assert.equal(emails.length, 3);
booking.updated_at = '2026-11-12T21:15:00Z';
failNotion = true;
assert.equal((await run()).status, 'partial');
assert.equal(emails.length, 3, '노션 조회 실패를 미완료로 간주하지 않음');
console.log('외부 요청 모의 검증: 중복 방지·변경 취소·노션 장애 시 발송 차단 통과');
failNotion = false; documentFails = true; booking.status = 'booked';
booking.id = '00000000-0000-4000-8000-000000000002';
booking.updated_at = '2026-11-12T21:30:00Z';
const failureResult = await run();
assert.equal(failureResult.status, 'partial');
assert.match(emails.at(-1).body.text, /기준 문서의 최신 수동 문자 메시지를 읽지 못했습니다/);
assert.doesNotMatch(emails.at(-1).body.text, /새 원문|고맙습니다/);
console.log('최신 문서 재조회·문서 장애 시 과거 초안 재사용 차단 통과');

// 오전 9시 집계에서도 외부 통신 없이 실제 메일 본문을 확인합니다.
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response('', { status: 503 });
try {
  states.clear(); pages.clear(); emails.length = 0; documentFails = false;
  booking.updated_at = '2026-11-12T23:55:00Z';
  booking.interview_slots.starts_at = '2026-11-13T00:10:00Z';
  const dailyNow = Date.parse('2026-11-13T00:00:00Z');
  webGroups.push({ id: '시범', name: '시범', talk_meetings: [{ starts_at: '2026-11-15T15:00:00Z', week_number: 1 }] });
  failDaily = true;
  await assert.rejects(run(dailyNow), /503/);
  failDaily = false;
  const pendingDaily = states.get('mail:daily:2026-11-13');
  assert.ok(pendingDaily.shared && !states.has('daily:2026-11-13'));
  assert.equal((await run(dailyNow)).status, 'passed');
  assert.equal(progressMember.properties['멤버 소개 작성 완료'].checkbox, true, '다음 대조 때 작성 완료를 반영함');
  const daily = emails.find(email => email.body.subject.includes('운영 할 일'));
  assert.ok(daily, '오전 9시 집계 메일을 생성함');
  const shared = states.get('daily:2026-11-13').briefing;
  webGroups.pop();
  assert.match(daily.body.html, /오늘의 운영 요약<\/h2><table.*이번 주 점검할 모임 없음.*예약 화면 보기<\/a>.*지금 할 일<\/h2>/s);
  assert.doesNotMatch(daily.body.html, />https:\/\/[^<]+\/interview\/apply<\/a>/);
  assert.equal(shared, pendingDaily.shared);
  assert.equal(daily.body.text, pendingDaily.payload.text);
  assert.equal(emails.filter(e => /운영 (할 일|브리핑)/.test(e.body.subject)).length, 1);
  assert.equal(shared.split('지금 할 일')[0], daily.body.text.split('지금 할 일')[0]);
  assert.doesNotMatch(shared + daily.body.html, /전날 방문|주간 방문|모집 전환율|월간 홍보 성과|기수별 누적 손익/);
  assert.match(daily.body.html, /href="https:\/\/app.notion.com\/p\//);
  assert.match(daily.body.html, /id="readme-overdue".*현황판 업무 6<\/a>.*id="readme-today".*id="readme-next".*현황판 업무 20<\/a>/s);
  assert.doesNotMatch(shared, /notion.so\/6|notion.so\/20/);
  assert.match(shared, /오늘 마감 .*이번 주 점검할 모임 없음.*지금 할 일.*예약 안내.*다음 7일 일정.*2기 업무 현황판/s);
  assert.doesNotMatch(shared + daily.body.html, /D-3/, '웹에만 남은 모임은 브리핑과 메일에서 제외');
  assert.doesNotMatch(shared, /테스트|meet\.google|NaN|undefined/);
  assert.match(daily.body.text, /지금 할 일[\s\S]*서비스 점검[\s\S]*대상: 테스트[\s\S]*다음 7일 일정/);
  assert.doesNotMatch(daily.body.text, /해당 없음\(운영 점검\)|추가로 확인할 납부|기한 미정/);
  assert.match(daily.body.text, /오늘 오전 9:10/);
  assert.match(daily.body.text, /https:\/\/meet\.google\.com\/test/);
  assert.doesNotMatch(daily.body.text, /30분 후|시작 30분 전에 문자로/);
  const reservation = emails.find(email => email.body.subject.endsWith('예약 안내'));
  const draft = (mail, stage) => {
    const section = mail.body.text.split('\n\n────────\n\n').find(part => !stage || part.includes('대상: 테스트 · '+stage));
    assert.ok(section, '대상 단계의 메일 구역을 찾음');
    return section.split('③ 보낼 메시지 초안\n')[1].split('\n\n④ 다음 행동')[0];
  };
  assert.equal(draft(daily, '예약 안내'), draft(reservation), '예약 안내 초안은 개별 알림과 일일 요약이 같음');

  pages.get('1').properties['예약 안내'] = { checkbox: true };
  const paid = { '이름': title('가계부테스트'), '회비 납부': { select: { name: '납부' } }, '입금자명': text('입금자'), '실제 입금액': { number: 60000 }, '입금일': { date: { start: '2026-11-12' } } };
  paidMembers.push({ id: 'paid', properties: paid }, { id: 'missing', properties: { ...paid, '이름': title('누락테스트'), '입금자명': text('') } });
  paidMembers.push({ id: 'other-day', properties: { ...paid, '이름': title('다른날테스트'), '입금일': { date: { start: '2026-11-11' } } } });
  for (const member of ['paid', 'other-day']) ledgerRows.push({ member, properties: { '기수': { number: 1 }, '회원': { relation: [{ id: member }] }, '금액': { number: 50000 }, '입금자명': paid['입금자명'], '거래일': { date: { start: '2026-11-11T15:00:00Z' } } } });
  paidMembers.push({ id: 'manual', properties: { ...paid, '이름': title('수동기록'), '입금자명': text('수동기록') } });
  ledgerRows.push({ properties: { '기수': { number: 1 }, '구분': { select: { name: '수입' } },
    '입금 기록 키': text('2026-11-12|수동기록|60000|1기 참가비'), '금액': { number: 60000 },
    '입금자명': text('수동기록'), '거래일': { date: { start: '2026-11-11T15:00:00Z' } }
  }, url: 'https://notion.invalid/manual' });
  for (const id of ['confirmed', 'wrong-link', 'conflict', 'pending']) {
    paidMembers.push({ id, properties: { '이름': title(id + '회원'), '회비 납부': paid['회비 납부'], '실제 입금액': { number: id === 'conflict' ? 50000 : null } } });
    ledgerRows.push({ member: id, properties: {
      '회원': { relation: [{ id: id === 'wrong-link' ? 'other' : id }] }, '기수': { number: 1 }, '구분': { select: { name: '수입' } },
      '확인 상태': { select: { name: id === 'pending' ? '대기' : '확인 완료' } }, '금액': { number: 40000 }, '거래일': { date: { start: '2026-11-12' } }
    } });
  }
  states.delete('daily:2026-11-13'); states.delete('mail:daily:2026-11-13');
  emails.length = 0;
  assert.equal((await run(dailyNow)).status, 'passed');
  const reminderDaily = emails.find(email => email.body.subject.includes('운영 할 일'));
  const reminderDot = states.get('daily:2026-11-13').briefing;
  assert.match(reminderDot, /납부 내역 확인 · \d+건/);
  assert.doesNotMatch(reminderDot, /테스트|conflict회원|입금자명|meet\.google|confirmed회원|메시지 초안/);
  assert.match(reminderDaily.body.text, /2026-11-06 처리 확인 · 현황판 업무 6[\s\S]*다음 7일 일정[\s\S]*현황판 업무 20/);
  assert.doesNotMatch(reminderDaily.body.text, /현황판 업무 21|본문 완료/);
  assert.match(reminderDaily.body.text, /현황판 하위 체크 · 현황판 업무 6/);
  assert.match(reminderDaily.body.text, /수동기록 · 기존 수입과 중복 가능성이 있어 자동 기록 보류.*notion.invalid\/manual/);
  assert.equal(nextPayments.length, 0);
  assert.equal(states.has('notion-create:member:manual:cohort:1:payment'), false);
  assert.match(reminderDaily.body.text, /가계부테스트 · 회원 명단과 기존 가계부의 금액 대조 필요/);
  assert.match(reminderDaily.body.text, /다른날테스트 · 회원 명단과 기존 가계부의 금액·입금일 대조 필요/);
  assert.match(reminderDaily.body.text, /누락테스트 · 회원 명단에서 입금자명 입력 필요/);
  assert.doesNotMatch(reminderDaily.body.text, /confirmed회원|추가로 확인할 납부 건이 없습니다/);
  assert.match(reminderDaily.body.text, /conflict회원 · 회원 명단과 기존 가계부의 금액 대조 필요/);
  for (const id of ['wrong-link', 'pending']) assert.ok(reminderDaily.body.text.includes(id + '회원 · 가계부 수입과 회원 연결 확인 필요'));
  assert.match(draft(reminderDaily, '30분 전 안내'), /오늘 오전 9:10/);
  assert.doesNotMatch(reminderDaily.body.text, /30분 후|시작 30분 전에 문자로/);
  assert.match(reminderDaily.body.text, /⑤ 다음 메시지 초안\n테스트님, 고맙습니다/);
  for (const [name, start] of [['금요일', 18], ['토요일', 19]]) {
    meetingSchedules.push({ id: name, properties: { '날짜': title(name), '시간': text('15:00–18:00'),
      ...Object.fromEntries([1, 2, 3, 4].map((round, i) => [round + '회차', { date: { start: new Date(Date.UTC(2026, 11, start + i * 14)).toISOString().slice(0, 10) } }])) } });
  }
  const morning = async day => {
    const result = await run(Date.parse(day + 'T09:00:00+09:00'));
    assert.equal(result.status, 'passed', result.errors.join(', '));
    return emails.find(mail => mail.body.subject.includes(day + ' 운영 할 일')).body;
  };
  const wed = await morning('2026-12-16');
  assert.doesNotMatch(wed.text, /가이드 사전 답변 준비|개인정보 파기 검토/);
  const venueTask = [...pages.values()].find(p => p.properties['할 일']?.title[0].text.content.includes('장소 게시'));
  assert.equal(venueTask.properties['상태'].select.name, '대기');
  assert.equal(venueTask.properties['기수'].select.name, '1기');
  assert.equal(venueTask.properties['목표 마감일'].date.start, '2026-12-16');
  assert.ok(wed.text.includes(venueTask.url));
  venueTask.properties['상태'].select.name = '완료';
  const thurs = await morning('2026-12-17');
  assert.ok(!thurs.text.includes(venueTask.url));
  const keys = [...pages.values()].filter(p => p.properties['할 일']).map(p => p.properties['중복 방지 키'].rich_text[0].text.content);
  assert.equal(new Set(keys).size, keys.length);
  assert.doesNotMatch(thurs.text, /가이드 사전 답변 준비 — 금요일 · 1회차/);
  const friday = thurs.text.split('지금 할 일')[1].split('토요일 모임')[0];
  assert.doesNotMatch(thurs.text + thurs.html, /전날 준비/);
  assert.ok(!keys.some(k => k.endsWith(':전날 준비')));
  assert.doesNotMatch(friday, /장소 게시|가이드에게 최종 발제문/);
  assert.doesNotMatch(thurs.html, /가이드 사전 답변 준비/);
  assert.ok(!keys.some(k => k.includes('가이드 사전 답변 준비')));
  assert.match(thurs.text, /토요일 모임[\s\S]*오늘 · 장소 게시/);
  const count = emails.length;
  await morning('2026-12-17');
  assert.equal(emails.length, count);
  const webMeeting = { week_number: 1, starts_at: '2026-12-18T15:00:00+09:00', venue: '첫 장소' };
  webGroups.push({ id: '금', name: '금요일', duration_minutes: 180, talk_meetings: [webMeeting] });
  meetingSchedules[0].properties['장소'] = text('첫 장소');
  const meetingDay = await morning('2026-12-18');
  const removedTasks = /인쇄 담당 확정|시작 전 현장 확인|종료 직후 출석과 인사|실천 기록 준비/;
  assert.doesNotMatch(thurs.text + meetingDay.text + meetingDay.html, removedTasks);
  assert.doesNotMatch(emails.find(e => e.body.subject.includes('2026-12-18 운영 할 일')).body.text, removedTasks);
  const tick = time => run(Date.parse('2026-12-18T' + time + ':00+09:00'));
  const changes = () => emails.filter(e => e.body.subject.startsWith('[READ ME] 오늘 '));
  meetingSchedules[1].properties['장소'] = text('다음 날 장소');
  assert.equal((await tick('09:01')).status, 'passed');
  assert.equal(changes().length, 0);
  meetingSchedules[0].properties['장소'] = text('바뀐 장소');
  failChangeMail = true;
  assert.equal((await tick('09:02')).status, 'partial');
  failChangeMail = false;
  await tick('09:03');
  assert.equal(changes().length, 1);
  assert.match(changes()[0].body.subject, /금요일 모임 장소 변경 · 첫 장소 → 바뀐 장소/);
  assert.match(changes()[0].body.text, /첫 장소 → 바뀐 장소[\s\S]*‘첫 장소’입니다[\s\S]*오후 3시 그대로[\s\S]*지금 할 일[\s\S]*정확한 주소를 반영[\s\S]*확정 후 보낼 문자 예시/);
  webMeeting.venue = '바뀐 장소';
  await tick('09:04');
  assert.equal(changes().length, 1, '회원 화면에 동일한 변경을 반영하면 중복 발송하지 않음');
  webMeeting.starts_at = '2026-12-18T16:00:00+09:00';
  await tick('09:05');
  assert.match(changes()[1].body.text, /회원 화면에서 시작 시간[\s\S]*종료 시간[\s\S]*노션 일정표에도 반영[\s\S]*시작 시간이 오후 3시에서 오후 4시로 늦춰졌어요/);
  await tick('09:06');
  assert.equal(changes().length, 2);
  webGroups[0].duration_minutes = 90;
  await tick('09:07');
  assert.match(changes()[2].body.text, /회원 화면에서 종료 시간/);
  assert.equal(new Set(changes().map(mail => mail.key)).size, 3);
  meetingSchedules[0].properties['시간'] = text('16:00–17:30');
  await tick('09:08');
  meetingSchedules[0].properties['장소'] = text('최종 장소');
  webMeeting.venue = '최종 장소';
  await tick('09:09');
  assert.match(changes()[3].body.text, /지금 할 일\n1\. 회원\(/);
  assert.doesNotMatch(changes()[3].body.text, /정확한 주소를 반영|노션 일정표에도 반영/);
  const venueMails = () => emails.filter(e => e.body.subject.startsWith('[READ ME] 장소 확인'));
  venueLines = ['운영자 참고 · 1기 1회차 장소 (별도 준비물 없음)', '12월 18일(금) 최종 장소', '서울 101호'];
  meetingSchedules[0].properties['장소'] = text('');
  webMeeting.venue = '최종 장소\n서울 101호';
  await tick('09:10');
  const before = emails.length;
  venueLines[2] = '서울 102호';
  await tick('09:11');
  await tick('09:12');
  assert.equal(emails.length, before + 1);
  assert.equal(venueMails().length, 1);
  assert.match(venueMails()[0].body.text, /구글 문서 확정 장소 · 최종 장소\n서울 102호[\s\S]*홈페이지 · 최종 장소\n서울 101호/);
  assert.doesNotMatch(venueMails()[0].body.text, /노션 모임 구성/);
  webMeeting.venue = '최종 장소\n서울 102호';
  await tick('09:13');
  meetingSchedules[0].properties['장소'] = text('최종 장소');
  await tick('09:14');
  assert.equal(venueMails().length, 1);
  meetingSchedules[0].properties['장소'] = text('이전 장소');
  await tick('09:15');
  assert.equal(venueMails().length, 2);
  assert.match(venueMails()[1].body.text, /노션 모임 구성 · 이전 장소/);
  assert.doesNotMatch(venueMails()[1].body.text, /홈페이지 ·/);
  venueLines = [];
  assert.doesNotMatch((await morning('2027-01-30')).text, removedTasks);
  assert.ok(![...pages.values()].some(p => removedTasks.test(p.properties['할 일']?.title[0].text.content)));
  const resultPage = pages.get('1');
  booking.interview_slots.starts_at = '2027-02-15T23:45:00+09:00';
  assert.doesNotMatch((await morning('2027-02-16')).text, /테스트님 인터뷰 결과 안내/);
  const first = await morning('2027-02-17');
  assert.match(first.text, /테스트님 인터뷰 결과 안내 · 인터뷰 다음 날[\s\S]*인터뷰 진행 여부 먼저 확인[\s\S]*테스트님, READ ME 1기에 초대합니다[\s\S]*\/invitation\/1[\s\S]*2월 19일 오후 11시 59분[\s\S]*테스트님, 이번 기수에는 함께하기 어렵습니다/);
  resultPage.properties['인터뷰 기록 완료'] = { checkbox: true };
  assert.match((await morning('2027-02-18')).text, /결과 안내 마지막 날[\s\S]*결과를 정한 뒤[\s\S]*2월 20일/);
  assert.match((await morning('2027-02-19')).text, /기한 경과 · 인터뷰 후 3일/);
  resultPage.properties['결과 안내'] = { checkbox: true };
  assert.doesNotMatch((await morning('2027-02-20')).text, /테스트님 인터뷰 결과 안내/);
  resultPage.properties['결과 안내'] = { checkbox: false };
  booking.status = 'cancelled';
  const sunday = await morning('2027-02-21');
  assert.doesNotMatch(sunday.text, /테스트님 인터뷰 결과 안내/);
  for (const value of [sunday.html,states.get('daily:2027-02-21').ga4Weekly,states.get('daily:2027-02-21').briefing]) {
    assert.match(value,/기수별 누적 손익/);
    assert.doesNotMatch(value,/예상 기준 · 1회차/);
  }

  nextTables.get(second.members).push({ id: 'paid', parent: { data_source_id: second.members }, properties: {
    ...paid, '이름': title('재참여자'), '모임': { select: { name: '토요일' } }, '참여 상태': { select: { name: '확정' } }
  } });
  nextTables.get(second.schedule).push({ id: '두번째토요일', properties: {
    '날짜': title('토요일'), '시간': text('15:00–18:00'), '장소': text('첫 장소'),
    ...Object.fromEntries(['2027-02-27', '2027-03-13', '2027-03-27', '2027-04-10'].map((start,i) => [(i+1)+'회차', { date: { start } }]))
  } });
  nextApplications.push({ name: '재참여자', status: 'pending' }, { name: ' 시나 ', status: 'approved', group_id: null });
  nextTables.get(second.board).push({ id: 'second-task', properties: { '할 일': title('두 번째 현황판 점검'), '목표 마감일': { date: { start: '2027-02-22' } } } });
  venueLines = ['운영자 참고 · 2기 1회차 장소', '2월 27일(토) 두번째 장소', '서울 201호'];
  const mixed = await morning('2027-02-22');
  assert.match(mixed.text, /개인정보 파기 검토 · 3건[\s\S]*\/admin\/privacy/);
  assert.match(mixed.html, /개인정보 파기 검토/);
  assert.match(mixed.text, /장소 확인 · 2기 토요일[\s\S]*두번째 장소[\s\S]*노션 모임 구성 · 첫 장소/);
  venueLines = [];
  assert.match(mixed.text, /【2기】[\s\S]*재참여자[\s\S]*신청서 접수/);
  assert.doesNotMatch(mixed.text, /시나/);
  assert.match(mixed.text, /두 번째 현황판 점검/);
  assert.equal(nextPayments.length, 1);
  const receipt = nextPayments[0].properties;
  assert.equal(receipt['기수'].number, 2);
  assert.equal(receipt['2기 회원'].relation[0].id, 'paid');
  assert.deepEqual(receipt['잔액 요약'].relation, [{id:'428af476-cad5-81f0-a317-c8808d8ed47c'}]);
  assert.equal(receipt['회원'], undefined);
  assert.equal(receipt['입금 기록 키'].rich_text[0].text.content, 'member:paid:cohort:2:payment');
  for (const [i, id] of second.rounds.entries()) assert.ok(nextTables.get(id).some(row => row.properties['회차']?.number === i+1));
  const marked = nextTables.get(second.rounds[0])[0];
  marked.properties['사전 질문 안내'] = { checkbox: true };
  failNextSchedule = true;
  const partial = await run(Date.parse('2027-02-23T09:00:00+09:00'));
  assert.equal(partial.status,'partial');
  const partialMail = emails.find(mail => mail.body.subject.includes('2027-02-23 운영 할 일'));
  assert.match(partialMail.body.text, /1기 업무 현황판/);
  assert.match(partialMail.body.text, /2기 · 모임 업무를 불러오지 못했습니다/);
  failNextSchedule = false;
  await run(Date.parse('2027-02-23T09:01:00+09:00'));
  const retry = emails.find(mail => mail.body.subject.includes('2027-02-23 모임별 할 일'));
  assert.match(retry.body.text, /^2기/);
  assert.doesNotMatch(retry.body.text, /1기 금요일/);
  assert.equal(marked.properties['사전 질문 안내'].checkbox, true);
  assert.equal(nextPayments.length, 1);
  assert.ok(states.has('cohort:2:announced-schedules'));
  await morning('2027-02-27');
  nextTables.get(second.schedule)[0].properties['장소'] = text('새 장소');
  await run(Date.parse('2027-02-27T09:05:00+09:00'));
  await run(Date.parse('2027-02-27T09:06:00+09:00'));
  const secondChanges = emails.filter(m => m.body.subject.startsWith('[READ ME] 오늘 2기'));
  assert.equal(secondChanges.length, 1);
  assert.match(secondChanges[0].body.text, /2기 토요일[\s\S]*첫 장소 → 새 장소/);
  assert.equal(nextPayments.length, 1);
  Object.assign(booking, { id: '00000000-0000-4000-8000-000000000003', cohort: '2기', name: '신규참여자', status: 'booked',
    updated_at: '2027-03-01T00:00:00Z', interview_slots: { starts_at: '2027-03-01T15:00:00+09:00' } });
  disposalCount = 0;
  const monthly = await morning('2027-03-01');
  assert.ok(states.get('interview-document:' + booking.id).notice.includes(second.interviewDocumentId));
  assert.doesNotMatch(monthly.text, /개인정보 파기 검토/);
  for (const value of [monthly.html,states.get('daily:2027-03-01').ga4Monthly,states.get('daily:2027-03-01').briefing]) {
    assert.match(value,/기수별 누적 손익[\s\S]*예상 기준 · 1회차/);
  }
  assert.equal(nextTables.get(second.tasks).length, 1);
  assert.equal(nextTables.get(second.tasks)[0].properties['상태'].select.name, '할 일');
  const result = await morning('2027-03-02');
  assert.match(result.text, /2기 · 신규참여자님 인터뷰 결과 안내[\s\S]*2기 초대장 페이지 준비 전/);
  assert.doesNotMatch(result.text, /invitation\/[12]/);
  assert.equal(nextTables.get(second.tasks).length, 1);
  assert.ok(emails.some(mail => mail.body.subject.endsWith('예약 안내') && mail.body.text.includes(second.interviewDocumentId)));
  booking.updated_at = '2027-03-02T00:01:00Z';
  booking.interview_slots.starts_at = '2027-03-03T15:00:00+09:00';
  await run(Date.parse(booking.updated_at));
  const documentState = () => states.get('interview-document:' + booking.id);
  assert.match(documentState().notice, /2027-03-03_신규참여자/);
  assert.ok(documentState().notice.includes(second.interviewDocumentId));
  booking.status = 'cancelled';
  await run(Date.parse(booking.updated_at) + 60000);
  assert.equal(documentState().status, 'cancelled');
  assert.ok(documentState().notice.includes(second.interviewDocumentId));
  console.log('1·2기 동시 운영 메일, 재참여 입금, 회차 체크 보존, 2기 단독 복구 및 신규 인터뷰 통과');
} finally {
  globalThis.fetch = originalFetch;
}
console.log('임박한 예약의 일일 요약·개별 알림 시간 안내 일치 검증 통과');
