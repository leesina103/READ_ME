import { done, isDailyRecipient, isFormCheck, koreanDay, readText, stepDone, webJoined } from './domain.mjs';
import { first, roundRows } from './cohorts.mjs';
import { receivesFirstNotice, sessionSchedule, skipsMeetingNotices } from './cohort-operations.mjs';
import { staffSteps } from './meeting-agenda.mjs';
import { taskLabel } from './briefing.mjs';

const dayMs = 86400000;
const date = value => value && (String(value).length === 10 ? value : koreanDay(value));
const status = prop => prop?.status?.name || prop?.select?.name;
const name = row => readText(Object.values(row.properties).find(p => p.title));
const rounds = [1, 2, 3, 4];

export async function notionAgenda({ config = first, day, query, notion, bookings = [], meetings, detailed = new Set() }) {
  const { roots, label, board, tasks: taskSource, schedule, members } = config;
  const memberUrl = 'https://app.notion.com/p/' + roots[0][0];
  const sources = { board, tasks: taskSource, schedule, members, ...config.sources };
  const rows = { meeting: [], interviews: [], cohort: await roundRows(query, config) };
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
  const teams = rows.schedule.map(row => ({ row, name: name(row), sessions: rounds.map(r => sessionSchedule(row, r, config)) }));
  function teamFor(label) {
    const exact = teams.find(t => t.name === label);
    const weekday = label?.match(/[월화수목금토일]요일/)?.[0];
    const matches = weekday ? teams.filter(t => t.name.includes(weekday)) : [];
    return exact || (matches.length === 1 ? matches[0] : undefined);
  }
  const documents = roots.map(([id, title]) => ({ row: { id }, title }));
  const scheduled = [];
  const conflicts = [];
  const boardNotices = [];
  const meetingActions = new Map([['8', '사전 질문 안내'], ['8-1', '사전 질문 마감 알림'], ['8-2', '모임 전날 안내'], ['9', '실천과 기록 안내']]);
  const prep = new Map();
  for (const row of rows.board) {
    const p = row.properties;
    const key = readText(p['중복 방지 키']);
    if (key.startsWith('meeting-prep:')) {
      prep.set(key, row);
      continue;
    }
    const due = date(p['목표 마감일']?.date?.start);
    if (['완료', '취소'].includes(status(p['상태'])) || (due && due > end)) continue;
    const boardItem = [row, name(row), status(p['분야']) || '업무 현황판', due];
    const number = name(row).match(/^\[(8(?:-[12])?|9)번\]/)?.[1];
    if (number && due) boardNotices.push({ boardItem, number });
    else add(...boardItem);
    documents.push({ row, title: name(row), due });
  }
  for (const row of rows.interviews) documents.push({ row, title: '인터뷰 후속 확인 · ' + name(row).split('(')[0].trim() });
  for (const t of teams) {
    const guide = rows.members.filter(r => teamFor(status(r.properties['모임'])) === t && status(r.properties['참여 상태']) === '확정' && status(r.properties['역할']) === '가이드').map(name).join(', ');
    for (const round of rounds) {
      const s = t.sessions[round - 1];
      if (!s) continue;
      for (const step of staffSteps(s, round, guide)) {
        if (meetings?.coveredSteps.has(step.key)) continue;
        const row = prep.get(step.key);
        if (row && done(row)) continue;
        add(row || t.row, step.label, t.name + ' · ' + round + '회차', step.day);
      }
    }
  }
  for (const row of rows.tasks) {
    const p = row.properties;
    if (!isDailyRecipient(name(row)) || !isDailyRecipient(readText(p['대상자']))) continue;
    if (done(row) || readText(p['중복 방지 키']).startsWith('meeting-prep:')) continue;
    const stage = status(p['단계']) || readText(p['기존 할 일']);
    const bookingId = readText(p['예약 ID']);
    const booking = bookingId && bookings.find(b => b.id === bookingId);
    if (booking && (booking.status === 'cancelled' || booking.no_show || booking.cohort !== label)) continue;
    const member = rows.members.find(m => p['회원']?.relation?.some(ref => ref.id === m.id));
    const recipient = member ? name(member) : name(row);
    const group = member && status(member.properties['모임']) || '사람별 운영 할 일';
    const list = config === first ? 'https://app.notion.com/p/7516b72b68d14a9a86f3c4ad895957b3' : memberUrl;
    if (!detailed.has(row.id) && !stepDone(row, stage) && !(isFormCheck(stage) && webJoined(member?.properties))) add(row, stage || readText(p['다음 행동']) || name(row), group, p['기한']?.date?.start, recipient, list);
    const interview = p['인터뷰 날짜']?.date?.start;
    if (!detailed.has(row.id + ':result') && interview && stage !== '결과 안내' && !stepDone(row, '결과 안내')) add(row, '인터뷰 결과 안내', group, Date.parse(date(interview)) + dayMs, recipient, list);
  }
  for (const row of rows.members) {
    const p = row.properties;
    if (!isDailyRecipient(name(row))) continue;
    if (['불참', '보류'].includes(status(p['참여 상태'])) || status(p['역할']) !== '회원') continue;
    const group = status(p['모임']) || label + ' 회원';
    const list = config === first ? 'https://app.notion.com/p/ff409e628ba24f67b6226e54c3d29064' : memberUrl;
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
    if (kind === '파티 일정' && !p['파티 일정 확정']?.checkbox) add(row, '파티 일정 확정', label);
    const member = rows.members.find(r => p['회원']?.relation?.some(ref => ref.id === r.id));
    if (!member || status(member.properties['참여 상태']) !== '확정') continue;
    for (const [field, prop] of Object.entries(p)) {
      if (!field.endsWith(' 예정')) continue;
      const task = field.slice(0, -3);
      if (kind !== '마무리' && task !== '회차 후기 요청' && skipsMeetingNotices(member)) continue;
      if (p[task]?.checkbox || (['사전 질문 안내', '실천과 기록 안내'].includes(task) && !receivesFirstNotice(member))) continue;
      if (kind === '마무리' ? !['파티 초대', '전체 후기 요청', '파티 후기 요청'].includes(task) : ['파티 초대', '전체 후기 요청', '파티 후기 요청'].includes(task)) continue;
      if (task === '회차 후기 요청' && p['회차']?.number !== 2) continue;
      if ((task === '파티 초대' || task === '파티 후기 요청') && status(p['파티 초대 대상']) === '제외') continue;
      if (task === '파티 후기 요청' && status(p['파티 출석']) === '결석') continue;
      if (task === '실천·기록 마감 알림' && status(p['실천·기록 작성 확인']) === '작성') continue;
      const target = [readText(p['모임명'] ?? p['모임']) || label, p['회차']?.number ? p['회차'].number + '회차' : kind].join(' · ');
      const due = date(prop.date?.start);
      if (due && due <= end && isDailyRecipient(name(member))) scheduled.push({ task, target, due, round: p['회차']?.number });
      if (meetings?.covered.has(row.id + ':' + task)) continue;
      const time = due > day && prop.date?.start?.includes('T') ? new Date(prop.date.start).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', timeStyle: 'short' }) + ' ' : '';
      add(row, time + task, target, due, name(member), config === first ? 'https://app.notion.com/p/41caf476cad58120aed2fb765fd3881a' : memberUrl);
    }
  }
  for (const item of items) {
    const round = item.action.match(/^(\d+)회차.*(?:아웃풋|OUTPUT) 질문 작성/i)?.[1];
    if (!round) continue;
    const sendDay = scheduled.filter(s => s.task === '실천과 기록 안내' && s.round === Number(round) && s.due >= day).map(s => s.due).sort()[0];
    if (sendDay && item.day > sendDay) {
      conflicts.push('□ 일정 확인 · ' + item.action + ' 기한은 ' + item.day + '입니다. ' + sendDay + ' 안내 발송 전에 질문을 확정해 주세요.\n' + item.url);
    }
  }
  const boardLinks = [];
  for (const { boardItem, number } of boardNotices) {
    const [row, title, , due] = boardItem;
    const weekday = title.match(/[월화수목금토일]요일/)?.[0];
    const round = title.match(/(\d+)회차/)?.[1];
    if (scheduled.some(s => s.due === due && s.task === meetingActions.get(number) &&
      (!weekday || s.target.includes(weekday)) && (!round || s.round === Number(round)))) {
      if (due <= day && row.url) boardLinks.push(number + '번 업무 확인 · ' + row.url);
    } else add(...boardItem);
  }
  for (const row of rows.meeting) {
    const p = row.properties;
    if (name(row) === '토의 진행 문서 확인하기' && !p['문서 확인 완료']?.checkbox) add(row, name(row), status(p['모임']) + ' · ' + p['회차']?.number + '회차', p['모임 날짜']?.date?.start);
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
  const tasks = [...(meetings?.tasks || []), ...conflicts];
  const sharedTasks = [...(meetings?.sharedTasks || [])];
  if (conflicts.length) sharedTasks.push('□ 아웃풋 질문 작성과 안내 발송 기한 충돌 ' + conflicts.length + '건');
  const upcoming = new Map();
  const deadlines = { late: [], dueNow: [], sharedLate: [], sharedDueNow: [] };
  for (const item of items) {
    const scope = item.target.match(/[월화수목금토일]요일|\d{1,2}회차/g)?.join(' · ');
    const shared = taskLabel(item.action) + (item.names ? ' (' + item.names.size + '명)' : '') + (scope ? ' · ' + scope : '');
    const names = item.names ? ' (' + [...item.names].sort((a, b) => a.localeCompare(b, 'ko')).join(', ') + ')' : '';
    const target = item.target === '업무 현황판' ? '' : ' · ' + item.target;
    if (item.day <= day) {
      const late = item.day < day;
      const prefix = '□ ' + (late ? item.day + ' 처리 확인 · ' : '');
      deadlines[late ? 'sharedLate' : 'sharedDueNow'].push(prefix + shared);
      deadlines[late ? 'late' : 'dueNow'].push(prefix + item.action + names + target + '\n' + item.url);
    } else {
      if (!upcoming.has(item.day)) upcoming.set(item.day, []);
      const audience = item.names?.size > 1 ? ' (' + item.names.size + '명)' : names;
      upcoming.get(item.day).push({ shared: '• ' + shared, full: '• ' + (item.target.startsWith('매주 ') ? item.target + ' · ' + item.action : item.action + audience + target) + '\n' + item.url });
    }
  }
  const future = [];
  const sharedFuture = [];
  for (const [due, lines] of [...upcoming].sort(([a], [b]) => a.localeCompare(b))) {
    const weekday = '일월화수목금토'[new Date(due).getUTCDay()];
    const heading = due + '(' + weekday + ')\n';
    future.push(heading + lines.map(l => l.full).join('\n'));
    sharedFuture.push(heading + lines.map(l => l.shared).join('\n'));
  }
  const drafts = [...(meetings?.drafts || []), ...boardLinks];
  const text = dailySummary(day, { ...deadlines, tasks, drafts, future, boards: [config] });
  return { text, ...deadlines, tasks, sharedTasks, drafts, future, sharedFuture, dated: items.length, undated,
    overdue: deadlines.late.length, today: deadlines.dueNow.length };
}

export function dailySummary(day, { tasks, drafts = [], future, boards = [first], overview, late = [], dueNow = [] }, extra = []) {
  const sections = [day + ' 기준 · READ ME 운영 할 일', ...(overview ? [overview] : []), '지금 할 일'];
  const complete = overview?.includes('기한 지남 ');
  if (late.length || complete) sections.push('기한 지남', ...(late.length ? late : ['기한이 지난 업무가 없습니다.']));
  if (dueNow.length || complete) sections.push('오늘 마감', ...(dueNow.length ? dueNow : ['오늘 마감인 업무가 없습니다.']));
  if (tasks.length) sections.push('추가 확인', ...tasks);
  if (!complete && !late.length && !dueNow.length && !tasks.length && !drafts.length && !extra.length) sections.push('오늘 확인할 업무가 없습니다.');
  if (drafts.length) sections.push(...drafts);
  if (extra.length) sections.push(...extra);
  if (future.length || complete) sections.push('다음 7일 일정', ...(future.length ? future : ['다음 7일에 마감인 업무가 없습니다.']));
  for (const config of boards) sections.push(config.label + ' 업무 현황판 · https://app.notion.com/p/' + config.roots[1][0]);
  return sections.join('\n\n');
}
