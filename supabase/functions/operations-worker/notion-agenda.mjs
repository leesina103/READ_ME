import { TASKS, MEMBERS, done, isDailyRecipient, isFormCheck, koreanDay, readText, stepDone, webJoined } from './domain.mjs';
import { COHORT_TASKS, sessionSchedule } from './cohort-operations.mjs';
import { staffSteps } from './meeting-agenda.mjs';

const sources = {
  board: '42baf476-cad5-816a-82f1-000b4b524d7e', venue: '431af476-cad5-8147-85ef-000b0cfc0628',
  onsite: '430af476-cad5-819a-8f76-000b0b1148af', promo: '42faf476-cad5-817b-9ede-000b1d6f7ae8',
  online: '42baf476-cad5-81f6-8827-000b89262145', meeting: '42baf476-cad5-8112-b9a1-000bf184deb3',
  facilitation: '42baf476-cad5-81b3-887f-000b1218f30d', schedule: 'f0ecf5eb-e1d2-4ee3-9307-cf054eb988b6',
  members: MEMBERS, tasks: TASKS, cohort: COHORT_TASKS, interviews: '416af476-cad5-8083-af32-000b30de4355'
};
const roots = [['414af476cad5812e8d7cd7ba638aec0b', '1기 - 관계'], ['42baf476cad5803e8acfe75e88d0c5ec', '1기(관계) 업무 현황판']];
const dayMs = 86400000;
const date = value => value && (String(value).length === 10 ? value : koreanDay(value));
const status = prop => prop?.status?.name || prop?.select?.name;
const name = row => readText(Object.values(row.properties).find(p => p.title));
const rounds = [1, 2, 3, 4];

export async function notionAgenda({ day, query, notion, bookings = [] }) {
  const rows = {};
  // 원본 표마다 한 번만 읽습니다. 같은 표를 보여 주는 여러 연결 보기는 제외합니다.
  for (const [key, source] of Object.entries(sources)) {
    try { rows[key] = await query(source); }
    catch (error) { throw new Error('notion-agenda ' + key + ' ' + error.message); }
  }
  const end = koreanDay(Date.parse(day) + 7 * dayMs);
  const items = [];
  const notices = new Map();
  let undated = 0;
  function add(row, action, target, due, recipient, listUrl) {
    if (!isDailyRecipient(recipient)) return;
    const deadline = date(due);
    if (!deadline) { undated++; return; }
    if (deadline > end) return;
    const item = { day: deadline, action, target, url: row.url || 'https://www.notion.so/' + row.id.replaceAll('-', '') };
    if (recipient) {
      const key = JSON.stringify([deadline, action, target, listUrl]);
      const prior = notices.get(key);
      if (prior) { prior.names.add(recipient); prior.url = listUrl; return; }
      item.names = new Set([recipient]);
      notices.set(key, item);
    }
    items.push(item);
  }
  const teams = rows.schedule.map(row => ({ row, name: name(row), sessions: rounds.map(r => sessionSchedule(row, r)) }));
  function teamFor(label) {
    const exact = teams.find(t => t.name === label);
    const weekday = label?.match(/[월화수목금토일]요일/)?.[0];
    const matches = weekday ? teams.filter(t => t.name.includes(weekday)) : [];
    return exact || (matches.length === 1 ? matches[0] : undefined);
  }
  const documents = roots.map(([id, title]) => ({ row: { id }, title }));
  const firstQuestionDays = new Set();
  let boardQuestion;
  for (const row of rows.board) {
    const p = row.properties;
    const due = date(p['목표 마감일']?.date?.start);
    if (['완료', '취소'].includes(status(p['상태'])) || (due && due > end)) continue;
    const boardItem = [row, name(row), status(p['분야']) || '업무 현황판', due];
    if (row.id.replaceAll('-', '') === '42baf476cad5810fabf6f5ea09d698c3') boardQuestion = boardItem;
    else add(...boardItem);
    documents.push({ row, title: name(row), due });
  }
  for (const row of rows.interviews) documents.push({ row, title: '인터뷰 후속 확인 · ' + name(row).split('(')[0].trim() });
  const prep = new Map(rows.tasks.map(r => [readText(r.properties['중복 방지 키']), r]));
  for (const t of teams) {
    const guide = rows.members.filter(r => teamFor(status(r.properties['모임'])) === t && status(r.properties['참여 상태']) === '확정' && status(r.properties['역할']) === '가이드').map(name).join(', ');
    for (const round of rounds) {
      const s = t.sessions[round - 1];
      if (!s) continue;
      for (const step of staffSteps(s, round, guide)) {
        const row = prep.get(step.key);
        if (!row || !done(row)) add(row || t.row, step.label, t.name + ' · ' + round + '회차', step.day);
      }
    }
  }
  for (const row of rows.tasks) {
    const p = row.properties;
    if (!isDailyRecipient(name(row)) || !isDailyRecipient(readText(p['대상자']))) continue;
    if (done(row) || readText(p['중복 방지 키']).startsWith('meeting-prep:')) continue;
    const stage = status(p['단계']) || readText(p['기존 할 일']);
    const bookingId = readText(p['예약 ID']);
    if (bookingId && bookings.find(b => b.id === bookingId)?.status === 'cancelled') continue;
    const member = rows.members.find(m => p['회원']?.relation?.some(ref => ref.id === m.id));
    const recipient = member ? name(member) : name(row);
    const group = member && status(member.properties['모임']) || '사람별 운영 할 일';
    const list = 'https://app.notion.com/p/7516b72b68d14a9a86f3c4ad895957b3';
    if (!stepDone(row, stage) && !(isFormCheck(stage) && webJoined(member?.properties))) add(row, stage || readText(p['다음 행동']) || name(row), group, p['기한']?.date?.start, recipient, list);
    const interview = p['인터뷰 날짜']?.date?.start;
    if (interview && stage !== '결과 안내' && !stepDone(row, '결과 안내')) add(row, '인터뷰 결과 안내', group, Date.parse(date(interview)) + dayMs, recipient, list);
  }
  for (const row of rows.members) {
    const p = row.properties;
    if (!isDailyRecipient(name(row))) continue;
    if (['불참', '보류'].includes(status(p['참여 상태'])) || status(p['역할']) !== '회원') continue;
    const group = status(p['모임']) || '1기 회원';
    const list = 'https://app.notion.com/p/ff409e628ba24f67b6226e54c3d29064';
    if (status(p['회비 납부']) === '미납') add(row, '입금 확인', group, p['입금 기한']?.date?.start, name(row), list);
    if (!webJoined(p) && p['가입 신청서 링크 발송 (4-2번)']?.checkbox && !p['웹 가입 링크 발송 (6번)']?.checkbox && p['신청서 제출 기한']?.date && status(p['참여 상태']) !== '확정') add(row, '가입 신청서 제출 확인', group, p['신청서 제출 기한'].date.start, name(row), list);
    for (const [field, prop] of Object.entries(p)) {
      if (prop.type === 'checkbox' && prop.checkbox === false && /발송|안내 완료|작성 완료|가입 완료/.test(field)) add(row, field, name(row));
    }
  }
  for (const row of rows.cohort) {
    const p = row.properties;
    if (readText(p['운영 메모']) === '확정 명단에서 제외됨') continue;
    const kind = status(p['구분']);
    if (kind === '파티 일정' && !p['파티 일정 확정']?.checkbox) add(row, '파티 일정 확정', '1기');
    const member = rows.members.find(r => p['회원']?.relation?.some(ref => ref.id === r.id));
    if (!member || status(member.properties['참여 상태']) !== '확정') continue;
    for (const [field, prop] of Object.entries(p)) {
      if (!field.endsWith(' 예정')) continue;
      const task = field.slice(0, -3);
      if (p[task]?.checkbox || (task === '사전 질문 안내' && status(member.properties['역할']) !== '회원')) continue;
      if (kind === '마무리' ? !['파티 초대', '전체 후기 요청', '파티 후기 요청'].includes(task) : ['파티 초대', '전체 후기 요청', '파티 후기 요청'].includes(task)) continue;
      if (task === '회차 후기 요청' && p['회차']?.number !== 2) continue;
      if ((task === '파티 초대' || task === '파티 후기 요청') && status(p['파티 초대 대상']) === '제외') continue;
      if (task === '파티 후기 요청' && status(p['파티 출석']) === '결석') continue;
      if (task === '실천·기록 마감 알림' && status(p['실천·기록 작성 확인']) === '작성') continue;
      const target = [readText(p['모임']) || '1기', p['회차']?.number ? p['회차'].number + '회차' : kind].join(' · ');
      add(row, task, target, prop.date?.start, name(member), 'https://app.notion.com/p/41caf476cad58120aed2fb765fd3881a');
      if (task === '사전 질문 안내' && p['회차']?.number === 1 && prop.date?.start && isDailyRecipient(name(member))) firstQuestionDays.add(date(prop.date.start));
    }
  }
  if (boardQuestion && !firstQuestionDays.has(boardQuestion[3])) add(...boardQuestion);
  for (const row of rows.meeting) {
    const p = row.properties;
    if (name(row) === '토의 진행 문서 확인하기' && !p['문서 확인 완료']?.checkbox) add(row, name(row), status(p['모임']) + ' · ' + p['회차']?.number + '회차', p['모임 날짜']?.date?.start);
  }
  for (const row of rows.facilitation) {
    const p = row.properties, group = status(p['모임']), round = p['회차']?.number;
    if (!p['완료']?.checkbox) add(row, name(row), group + ' · ' + round + '회차 · ' + status(p['시점']), status(p['시점']) === '토의 중' ? teamFor(group)?.sessions[round - 1]?.start : undefined);
  }
  for (const key of ['venue', 'onsite', 'promo', 'online']) {
    for (const row of rows[key]) {
      for (const [field, prop] of Object.entries(row.properties)) {
        if (!(prop.type === 'checkbox' && !prop.checkbox) && !(field === '추가' && status(prop) === '미완료')) continue;
        const target = name(row);
        const session = key === 'venue' && teamFor(target)?.sessions[parseInt(field) - 1];
        const label = { venue: '장소 대관', onsite: '현장 준비', promo: '홍보글 게시', online: status(row.properties['구분']) || '온라인 질문' }[key];
        add(row, label + ' · ' + field, target, session ? session.start - 7 * dayMs : undefined);
      }
    }
  }
  for (const { row, title, due } of documents) {
    const id = row.id;
    let doc;
    try { doc = await notion('pages/' + id + '/markdown?markdown_version=v2'); }
    catch (error) { throw new Error('notion-agenda ' + id + ' ' + error.message); }
    if (doc.truncated || typeof doc.markdown !== 'string') throw new Error(title + ' 본문 전체 확인 필요');
    const path = [];
    for (const raw of doc.markdown.split('\n')) {
      const line = raw.trim();
      if (line.startsWith('<toggle')) path.push('');
      else if (line === '</toggle>') path.pop();
      else if (line.startsWith('- [ ] ')) {
        const action = line.slice(6).replace(/\s*\[\^https?:\/\/[^\]]+\]/g, '');
        if (row.id.replaceAll('-', '') === '42daf476cad58113a800dc22ff1c049d' && /7번 발송$/.test(action)) {
          const recipient = action.split('·')[0].trim();
          const matches = rows.members.filter(member => name(member) === recipient);
          if (matches.length === 1 && matches[0].properties['첫 모임 준비 안내 완료 (7번)']?.checkbox) continue;
        }
        add(row, action, [title, ...path].filter(Boolean).join(' · '), due);
      }
      else if (line && path.at(-1) === '') path[path.length - 1] = line;
    }
  }
  items.sort((a, b) => (a.day || '9999').localeCompare(b.day || '9999') || a.target.localeCompare(b.target, 'ko') || a.action.localeCompare(b.action, 'ko'));
  const lines = ['노션 미완료 업무 · ' + day + ' 기준 / ' + end + '까지'];
  let prior;
  for (const item of items) {
    if (item.day !== prior) {
      const d = (Date.parse(item.day) - Date.parse(day)) / dayMs;
      lines.push('', item.day + ' · ' + (d < 0 ? 'D+' + -d + ' 기한 지남' : d === 0 ? 'D-day · 오늘' : 'D-' + d));
      prior = item.day;
    }
    const names = item.names ? ' (' + [...item.names].sort((a, b) => a.localeCompare(b, 'ko')).join(', ') + ')' : '';
    lines.push('• ' + item.action + names + ' — ' + item.target + '  ' + item.url);
  }
  lines.push('', '기한 미정 ' + undated + '건');
  return { text: lines.join('\n'), dated: items.length, undated };
}
