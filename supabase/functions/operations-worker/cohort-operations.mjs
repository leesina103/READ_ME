import { first, cohortData, roundRows } from "./cohorts.mjs";
import { SITE, done, emailBody, isDailyRecipient, koreanDay, readText, text, title, when } from './domain.mjs';
import { MESSAGE_DOCUMENT_URL, MIDPOINT_REVIEW_PATH, renderMessage } from './message-templates.mjs';
import { meetingAgenda, publishedVenue } from './meeting-agenda.mjs';
import { admissionReminders } from './admission-reminders.mjs';
import { compareMeeting, watchMeetingChanges, matchDocumentVenues, venueWarning } from './meeting-changes.mjs';

export const COHORT_TASKS = first.rounds[0];
const DAY = 86400000;
const KEY = '중복 방지 키';
const MESSAGE_KEYS = ['8', '8-1', '8-2', '10', '9', '9-1', '11', '12', '13'];
const DUE = ['사전 질문 안내', '사전 질문 마감 알림', '모임 전날 안내', '회차 후기 요청', '실천과 기록 안내', '실천·기록 마감 알림', '파티 초대', '전체 후기 요청', '파티 후기 요청'];
const MIDPOINT_REVIEW = 3;
export const skipsMeetingNotices = member => member.properties['정규 모임 안내 제외']?.checkbox === true;
export const receivesFirstNotice = member => ['회원', '가이드'].includes(member.properties['역할']?.select?.name);
const SELECT = value => ({ select: { name: value } });
const DATE = value => ({ date: Number.isFinite(value) ? { start: new Date(value).toISOString() } : null });
const select = (p, key) => p[key]?.select?.name;
const written = (p, key) => ({ 작성: true, 미작성: false })[select(p, key)];
const dayAt = (day, time) => Date.parse(`${day}T${time}:00+09:00`);
const addDays = (day, days) => koreanDay(dayAt(day, '12:00') + days * DAY);
const at = (timestamp, days, time = '19:00') => dayAt(addDays(koreanDay(timestamp), days), time);
const dateLabel = value => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' }).format(value);
const timeLabel = value => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', timeStyle: 'short' }).format(value);
const meetingLabel = value => `${dateLabel(value)} ${timeLabel(value)}`;
const team = label => (label || '').match(/[월화수목금토일]요일/)?.[0];

export function sessionSchedule(page, round, config = first) {
  const p = page.properties;
  const day = p[`${round}회차`]?.date?.start?.slice(0, 10);
  const time = readText(p['시간']).match(/(\d{1,2}:\d{2})\s*[–~—-]\s*(\d{1,2}:\d{2})/);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || !time) return null;
  const [start, end] = time.slice(1).map(t => dayAt(day, t.padStart(5, '0')));
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return null;
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  // 신정 휴식이 있는 1기 2회차는 두 모임의 사전 질문만 연말에 함께 안내한다.
  const holidayBreak = config.number === 1 && round === 2 && ['2027-01-08', '2027-01-09'].includes(day);
  const questionOpens = holidayBreak ? dayAt('2026-12-23', '00:00') : round === 1 ? at(start, -14, '00:00') : start - 7 * DAY;
  const recordDue = config.number === 1 && round === 1 && ['2026-12-18', '2026-12-19'].includes(day)
    ? dayAt('2027-01-03', '23:59') : at(start, 7 + (7 - weekday) % 7, '23:59');
  const midpointDue = round === 2 ? at(recordDue, 1) : NaN;
  const sunday = (7 - weekday) % 7 || 7;
  return { teamId: page.id, start, end, recordDue, questionOpens, place: readText(p['장소']).trim(), supplies: readText(p['준비물']).trim(), stages: [
    [0, holidayBreak ? dayAt('2026-12-27', '19:00') : at(start, -7), at(start, -2)],
    [1, at(start, -2), at(start, -2, '23:59') + 60000],
    [2, at(start, -1), start],
    [MIDPOINT_REVIEW, midpointDue, midpointDue + 7 * DAY],
    [4, at(start, sunday, '15:00'), at(recordDue, 0)],
    [5, at(recordDue, 0), recordDue + 60000]
  ] };
}

function trackedProperties(member, round, schedule, note) {
  const p = member.properties;
  const name = readText(p['이름']);
  const group = select(p, '모임') || '미정';
  const properties = {
    '멤버·회차': title(`${name} · ${round ? `${round}회차` : '마무리'}`),
    '회원': { relation: [{ id: member.id }] },
    '구분': SELECT(round ? '회차' : '마무리'),
    '모임': text(group),
    '운영 메모': text(note || '')
  };
  if (round) {
    properties['회차'] = { number: round };
    properties['모임 연결'] = { relation: schedule?.teamId ? [{ id: schedule.teamId }] : [] };
  }
  if (round) properties['모임 날짜'] = DATE(schedule?.start);
  const stages = schedule?.stages || (round ? DUE.slice(0, 6).map((_, i) => [i, NaN]) : []);
  for (const [index, due] of stages) properties[DUE[index] + ' 예정'] = DATE(due);
  return properties;
}

function different(page, properties) {
  return Object.fromEntries(Object.entries(properties).filter(([key, expected]) => {
    const current = page.properties[key];
    if ('rich_text' in expected || 'title' in expected) return readText(current) !== readText(expected);
    if ('date' in expected) return (Date.parse(current?.date?.start) || null) !== (Date.parse(expected.date?.start) || null);
    if ('relation' in expected) return (current?.relation?.length ?? 0) !== expected.relation.length || current?.relation?.[0]?.id !== expected.relation[0]?.id;
    if ('select' in expected) return current?.select?.name !== expected.select.name;
    return current?.number !== expected.number;
  }));
}

function scheduledGroup(groups, label, schedule, round) {
  const matches = groups.filter(g => (team(g.name) || g.name) === (team(label) || label) &&
    g.talk_meetings.some(m => m.week_number === 2 * round - 1 && Date.parse(m.starts_at) === schedule.start));
  return matches.length === 1 ? matches[0] : null;
}

function readWebsite(groups, profiles, members, cases) {
  const matches = new Map();
  const normalized = value => value?.normalize('NFC').replace(/\s+/g, '');
  const aliases = row => {
    const name = normalized(readText(row.properties['이름']));
    const nick = normalized(readText(row.properties['닉네임']));
    return [name, nick, nick && name && nick + '(' + name + ')'].filter(Boolean);
  };
  for (const { member, schedule, round, group } of cases) {
    if (!schedule || matches.has(`${member.id}:${round}`)) continue;
    const week = 2 * round - 1;
    const matched = scheduledGroup(groups, group, schedule, round);
    const names = aliases(member);
    const candidates = profiles.filter(p => names.includes(normalized(p.full_name)));
    const candidate = candidates.length === 1 ? candidates[0] : null;
    const profile = candidate && matched && candidate.group_id === matched.id &&
      members.filter(m => aliases(m).includes(normalized(candidate.full_name))).length === 1 ? candidate : null;
    matches.set(`${member.id}:${round}`, {
      venue: matched?.talk_meetings.find(m => m.week_number === week)?.venue?.trim(),
      questionOpens: matched ? schedule.questionOpens : NaN,
      recordOpens: matched ? at(schedule.start, 1, '00:00') : NaN,
      question: profile?.completed_weeks.includes(week),
      record: profile?.completed_weeks.includes(week + 1),
      introduction: profile?.introduced
    });
  }
  return matches;
}

function draftFor(entry, templates, now, website, party, config) {
  const { label: COHORT, books: BOOKS, number } = config;
  const { index, member, round, schedule, page } = entry;
  const p = page.properties;
  const name = readText(member.properties['이름']);
  const web = website.get(`${member.id}:${round}`) || {};
  const week = 2 * round - 1;
  if (index === 1 || index === 2) {
    const warning = venueWarning(schedule, web.venue);
    if (warning) return { reason: warning, draft: '장소 확인 후 안내 문자를 준비해 주세요.' };
  }
  const talk = w => `${SITE}/membership/talk/${number}/${w}`;
  const midpointLink = SITE + MIDPOINT_REVIEW_PATH;
  const values = { '이름': name, '기수': COHORT, '기수 번호': String(number), '홈페이지 주소': SITE, '책 제목': BOOKS[round - 1], '중간 후기 링크': midpointLink, '회차 후기 링크': midpointLink,
    '전체 기수 후기 링크': `${SITE}/membership/review?event=cohort`, '파티 후기 링크': `${SITE}/membership/review?event=party` };
  let reason;
  let followUp, audience;
  if (schedule) Object.assign(values, {
    '날짜·요일·시간': meetingLabel(schedule.start), '장소': schedule.confirmedVenue || web.venue, '장소·주소': schedule.confirmedVenue || web.venue,
    '책 제목·준비물': `${BOOKS[round - 1]}${schedule.supplies === '없음' ? '' : ` · ${schedule.supplies || '[확인 필요: 준비물]'}`}`,
    '날짜': dateLabel(at(schedule.start, -2)), '날짜·일요일': dateLabel(schedule.recordDue),
    '주차': week, '마감 날짜': dateLabel(at(schedule.start, -2)),
    '이번 회차 사전 질문 링크': talk(week), '해당 주차 링크': talk(week + 1)
  });
  if (index === 0 && schedule) values['날짜·요일·시간'] = values['날짜·요일·시간'].replace('AM', '오전').replace('PM', '오후');
  if (index === 0 && entry.previousRecordDue && now < entry.previousRecordDue + 60000) {
    values['이전 실천 안내'] = `지난 모임의 ${week - 1}주차 실천과 기록은 ${dateLabel(entry.previousRecordDue)} 밤 11시 59분까지 남겨 주세요.\n${talk(week - 1)}`;
  }
  if (index === 0 || index === 1 || index === 4 || index === 5) {
    const opens = index < 2 ? web.questionOpens : web.recordOpens;
    if (!Number.isFinite(opens) || opens > now) reason = '웹 모임 날짜와 대화방 공개 상태를 확인하세요.';
  }
  if (index === 1 || index === 5) {
    const checked = written(p, index === 1 ? '사전 질문 작성 확인' : '실천·기록 작성 확인');
    const observed = index === 1 ? web.question : web.record;
    const complete = observed === true || checked === true ? true : (observed ?? checked);
    const introCheck = member.properties['멤버 소개 작성 완료 (7번 후)'] ?? member.properties['멤버 소개 작성 완료'];
    const introDone = introCheck?.checkbox === true || web.introduction === true;
    const needsIntro = round === 1 && index === 1 && web.introduction === false && !introDone;
    if (index === 5 && complete === true) return null;
    if (index === 1) {
      audience = [complete === undefined ? '질문 작성 여부 확인' : complete ? '장소 안내' : '장소 안내 + 사전 질문 마감', needsIntro && '자기소개'].filter(Boolean).join(' + ');
      const reminder = templates.templates?.['8-1']?.match(/\[(사전 질문 미작성인 경우:[^\]]+)\]/)?.[1];
      if (reminder) values[reminder] = complete === false ? `오늘 밤 11시 59분까지 사전 질문을 작성해 주세요.\n${talk(week)}` : '\u200B';

    }
    if (complete === undefined) reason ??= index === 1 ? '작성 여부를 확인하고 미작성자에게만 질문 마감 문구를 덧붙이세요.' : '작성 여부를 확인한 뒤 미작성인 경우에만 보내세요.';
    if (round === 1 && index === 1 && !introDone && web.introduction === undefined) followUp = '자기소개도 미작성인지 확인하세요.';
    const intro = templates.templates?.['8-1']?.match(/\[(첫 모임이며[^\]]+)\]/)?.[1];
    if (intro) values[intro] = needsIntro ? `자기소개도 함께 부탁드려요. 자기소개는 현재 기수 동료들에게만 보여요.\n${talk(0)}` : '\u200B';
  }
  if ((index === 1 || index === 2) && !publishedVenue(web.venue)) reason = '내 모임에 확정 장소와 주소를 게시한 뒤 안내하세요.';
  if (index === 6) {
    if (select(p, '파티 초대 대상') === '제외') return null;
    if (!party.ready || !Number.isFinite(party.deadline) || party.deadline <= now) reason = '파티 일정·장소·신청 기한을 확정하세요. 미확정이면 참석 의향을 먼저 확인하세요.';
    else if (!config.partyReady) reason = COHORT + ' 파티 초대장 페이지를 준비해 주세요.';
    else if (select(p, '파티 초대 대상') !== '대상') reason = '파티 초대 대상 여부를 확인하세요.';
    Object.assign(values, { '일시': party.ready ? meetingLabel(party.start) : undefined, '날짜·요일·시간': party.ready ? meetingLabel(party.start) : undefined,
      '장소': party.place, '파티 초대장 링크': party.ready ? `${SITE}/membership/party/${number}` : undefined,
      '신청 기한': Number.isFinite(party.deadline) ? when(party.deadline) : undefined });
  }
  if (index === 8) {
    const attendance = select(p, '파티 출석');
    if (attendance === '결석' || (attendance !== '참석' && select(p, '파티 초대 대상') === '제외')) return null;
    if (attendance !== '참석') reason = '파티 출석을 기록하고 실제 참석자에게만 보내세요.';
  }
  let draft = renderMessage(templates, MESSAGE_KEYS[index], values).replaceAll('\u200B', '').replace(/\n(?:[ \t]*\n){2,}/g, '\n\n').trim();
  if (index === 0 && select(member.properties, '역할') === '가이드' && !draft.includes('확인 필요:')) {
    draft += '\n\n가이드님도 함께 사전 질문에 답해 주시고, 모임 전에는 멤버들의 답변을 읽으며 나눠보고 싶은 이야기를 준비해 주세요 :)';
  }
  if (index === 6 && reason) return { reason, draft: '파티 정보와 대상이 확인되면 초대 문자 초안을 보내드립니다.' };
  if (!reason && /확인 필요:/.test(draft)) reason = '문자 초안에 표시된 빈 정보와 기준 문서를 확인하세요.';
  return { draft, reason, followUp, audience };
}

async function syncNoticeBoard({ config, batches, day, query, ensurePage, notion, state, save }) {
  if (!batches.size) return;
  const marker = 'notice-board:' + config.number;
  // 지난 업무도 마지막 체크를 반영하되, 지난 미발송 업무를 새로 만들지는 않습니다.
  const tasks = [...batches.values()].filter(t => !t.pending || koreanDay(t.due) >= day).sort((a, b) => a.due - b.due || a.index - b.index);
  const signature = JSON.stringify(tasks);
  if ((await state(marker))?.signature === signature) return;
  const rows = await query(config.board, { property: '할 일', title: { starts_with: '[8' } });
  const instructions = text('문자를 보낸 뒤 회원별 운영 체크표에 표시하세요. 발송 대상 전원을 체크하면 이 업무가 자동으로 완료됩니다.');
  let writes = 0;
  for (const { round, index, due, groups, pending } of tasks) {
    const number = MESSAGE_KEYS[index];
    const action = ['사전 질문 안내', '장소 안내 및 사전 질문 미작성자 마감 알림', '모임 전날 안내'][index];
    const labels = Object.values(groups).sort();
    const target = labels.join('·') === '금요일·토요일' ? '금·토 그룹 전체' : labels.join('·');
    const task = `[${number}번] ${target} · ${round}회차 ${action} 문자 발송`;
    const key = `${marker}:${round}:${number}:${Object.keys(groups).sort()[0]}`;
    const existing = rows.find(r => readText(r.properties[KEY]) === key) ||
      rows.find(r => readText(r.properties['할 일']) === task && !readText(r.properties[KEY]));
    if (existing && done(existing)) continue;
    const properties = { '할 일': title(task), '목표 마감일': { date: { start: koreanDay(due) } } };
    if (!pending) {
      if (!existing || readText(existing.properties['할 일']) !== task) continue;
      await notion('pages/' + existing.id, 'PATCH', { properties: { '상태': SELECT('완료') } });
    } else if (existing) {
      const patch = different(existing, { ...properties, [KEY]: text(key) });
      if (readText(existing.properties['운영 메모']) === '운영 안내에서 대상과 문구를 확인하고 직접 발송한 뒤 회원별 운영 체크표와 현황판에 완료 표시하세요.') {
        patch['운영 메모'] = instructions;
      }
      if (!Object.keys(patch).length) continue;
      await notion('pages/' + existing.id, 'PATCH', { properties: patch });
    } else {
      await ensurePage(config.board, KEY, key, { ...properties, '기수': SELECT(config.label), '상태': SELECT('대기'),
        '운영 메모': instructions });
    }
    // 대량 등록은 다음 실행에 이어서 처리해 다른 운영 알림 시간을 확보한다.
    if (++writes >= 6) return;
  }
  await save(marker, { signature });
}

export async function runCohortOperations({ config = first, now, dryRun, query, db, ensurePage, notion, state, save, send, templates, checkTime, dailyAgenda, dailySent = false }) {
  const { label: COHORT, books: BOOKS, members: MEMBERS, schedule: SCHEDULE, rounds } = config;
  const PREFIX = 'cohort:' + config.number + ':';
  const PARTY_KEY = PREFIX + 'party';
  const split = rounds.length > 1;
  const [members, schedules, rows] = await Promise.all([
    query(MEMBERS, { property: '참여 상태', select: { equals: '확정' } }), query(SCHEDULE), roundRows(query, config)
  ]);
  const byKey = new Map();
  for (const row of rows) {
    const member = row.properties['회원']?.relation;
    const savedKey = readText(row.properties[KEY]);
    // 기존 체크가 있으면 회원 관계로 같은 회차 행을 찾아 그대로 이어 씁니다.
    const key = savedKey || (row.sourceRound && member?.length === 1 ? PREFIX + member[0].id + ':' + row.sourceRound : '');
    if (!key.startsWith(PREFIX)) continue;
    if (byKey.has(key)) throw new Error('기수 운영 체크표 중복 행 확인 필요');
    byKey.set(key, row);
  }
  let partyPage = byKey.get(PARTY_KEY);
  if (!partyPage && !dryRun && members.length) partyPage = await ensurePage(rounds.at(-1), KEY, PARTY_KEY, { [split ? '이름' : '멤버·회차']: title('파티 일정 입력'), '구분': SELECT('파티 일정'), '운영 메모': text('파티 날짜·시각, 장소와 신청 기한을 입력하고 실제 초대장과 일치하면 일정 확정을 체크하세요.') });
  const partyProps = partyPage?.properties || {};
  const partyStart = Date.parse(partyProps['모임 날짜']?.date?.start);
  const partyPlace = readText(partyProps['파티 장소']).trim();
  const partyDeadline = Date.parse(partyProps['파티 신청 기한']?.date?.start);
  const party = { start: partyStart, place: partyPlace, deadline: partyDeadline, ready: partyProps['파티 일정 확정']?.checkbox === true && Number.isFinite(partyStart) && partyProps['모임 날짜'].date.start.includes('T') && Boolean(partyPlace) };
  const teams = schedules.map(page => {
    const name = readText(page.properties['날짜']).trim();
    return { name, weekday: team(name), time: readText(page.properties['시간']).trim(), sessions: [1, 2, 3, 4].map(round => sessionSchedule(page, round, config)) };
  });
  const groupLabel = g => g.weekday && teams.filter(t => t.weekday === g.weekday).length === 1 ? g.weekday : [g.name, g.time].filter(Boolean).join(' ');
  const sessionSets = teams.map(g => g.sessions);
  if (templates?.venues?.length) matchDocumentVenues(templates.venues, COHORT, sessionSets);
  const firstFifthWeek = Math.min(...sessionSets.map(s => s[2] ? at(s[2].start, -7) : Infinity));
  const lastRecordDue = Math.max(...sessionSets.map(s => s[3]?.recordDue ?? NaN));
  const expected = new Set([PARTY_KEY]);
  const cases = [];
  const dueEntries = [];
  const day = koreanDay(now);
  const agendaEntries = [];
  const boardBatches = new Map();
  const warnings = [];
  const connections = new Map();
  const roster = new Map();
  const heading = (group, round, schedule) => round ? `${COHORT} ${group} 모임 · ${2 * round - 1}주차 / ${round}회차 · ${BOOKS[round - 1]} · ${meetingLabel(schedule.start)}` : `${COHORT} ${group || ''} 기수 마무리`;
  let changes = 0;
  let missing = 0;
  let waiting = 0;
  for (const member of members) {
    const assigned = select(member.properties, '모임') || '';
    const candidates = teams.filter(g => g.name === assigned || (g.weekday && g.weekday === team(assigned)));
    const compact = value => value.replace(/[\s~–—-]/g, '');
    const matches = candidates.length <= 1 ? candidates : candidates.filter(g => g.time && compact(assigned).includes(compact(g.time)));
    const selected = matches.length === 1 ? matches[0] : null;
    const group = selected ? groupLabel(selected) : undefined;
    const sessions = selected?.sessions || [];
    if (selected) {
      if (!roster.has(selected)) roster.set(selected, []);
      roster.get(selected).push(member);
    }
    if (!sessions.length || sessions.some(s => !s)) {
      waiting++;
      connections.set(member.id, !assigned || assigned === '미정' ? '모임 미정' : !selected ? assigned + ' · 일정표와 일치하는 모임을 하나로 확인할 수 없음' :
        group + ' · ' + sessions.flatMap((s, i) => s ? [] : [i + 1 + '회차']).join(', ') + ' 날짜·시간 누락');
    }
    for (const round of [1, 2, 3, 4, 0]) {
      const key = PREFIX + member.id + ':' + round;
      expected.add(key);
      const schedule = sessions[round - 1];
      const note = !group ? COHORT + ' 회원 표의 모임 확정 및 일정 연결 확인 필요' : (round && !schedule ? COHORT + ' 모임 구성의 회차 날짜와 시간 확인 필요' : '');
      const properties = trackedProperties(member, round, schedule, note);
      let stages = schedule?.stages || [];
      if (round && skipsMeetingNotices(member)) {
        // 지난 발송 이력과 중간 후기는 유지하고 남은 정규 안내만 비웁니다.
        const saved = byKey.get(key)?.properties;
        for (const [index, , end] of stages) {
          if (index === MIDPOINT_REVIEW) continue;
          const field = DUE[index] + ' 예정';
          if (saved?.[DUE[index]]?.checkbox || end <= now) delete properties[field];
          else properties[field] = DATE(null);
        }
        stages = stages.filter(([index]) => index === MIDPOINT_REVIEW);
      }
      if (!round) {
        const invite = Number.isFinite(firstFifthWeek) ? firstFifthWeek : NaN;
        const close = Number.isFinite(lastRecordDue) ? at(lastRecordDue, 1) : NaN;
        const followUp = party.ready ? at(party.start, 1) : NaN;
        stages = [[6, invite, party.ready && party.start > invite ? party.start : invite + 56 * DAY], [7, close, close + 7 * DAY], [8, followUp, followUp + 7 * DAY]];
        for (const [index, due] of stages) properties[DUE[index] + ' 예정'] = DATE(due);
      }
      if (split) {
        if (round !== 2) delete properties['회차 후기 요청 예정'];
        properties['이름'] = properties['멤버·회차'];
        delete properties['멤버·회차'];
        properties['모임명'] = properties['모임'];
        properties['모임'] = properties['모임 연결'] || { relation: [] };
        delete properties['모임 연결'];
      }
      let page = byKey.get(key);
      if (!page) {
        missing++;
        if (!dryRun && changes < 6) {
          page = await ensurePage(rounds[round - 1] ?? rounds.at(-1), KEY, key, properties);
          changes++;
        }
      } else {
        const patch = different(page, properties);
        if (split && !readText(page.properties[KEY])) patch[KEY] = text(key);
        if (!dryRun && changes < 6 && Object.keys(patch).length) {
          page = await notion('pages/' + page.id, 'PATCH', { properties: patch });
          changes++;
        }
      }
      if (!page && dailyAgenda && isDailyRecipient(readText(member.properties['이름'])) && stages.some(([, due]) => Number.isFinite(due) && koreanDay(due) <= day)) warnings.push('체크표 연결 확인 · ' + readText(member.properties['이름']) + ' · ' + (round ? round + '회차' : '기수 마무리'));
      const entry = { member, round, schedule, page, group: round ? group : '', previousRecordDue: sessions[round - 2]?.recordDue };
      if (page) cases.push(entry);
      if (!isDailyRecipient(readText(member.properties['이름']))) continue;
      for (const [index, due, end] of stages) {
        if ((index === 0 || index === 4) && !receivesFirstNotice(member)) continue;
        if (!dryRun && schedule && index <= 2) {
          const batch = round + ':' + index + ':' + due;
          if (!boardBatches.has(batch)) boardBatches.set(batch, { round, index, due, groups: {}, pending: false });
          const item = boardBatches.get(batch);
          item.groups[schedule.teamId] = group;
          if (!page?.properties[DUE[index]]?.checkbox) item.pending = true;
        }
        if (!page) continue;
        if (dailyAgenda && Number.isFinite(due) && koreanDay(due) <= day && !page.properties[DUE[index]]?.checkbox) agendaEntries.push({ ...entry, group, index, due, end });
        if (now >= due && now < end && page.properties[DUE[index]]?.checkbox !== true) dueEntries.push({ ...entry, index, due });
      }
      checkTime();
    }
  }
  for (const [key, page] of byKey) {
    if (expected.has(key) || readText(page.properties['운영 메모']) === '확정 명단에서 제외됨') continue;
    if (!dryRun && changes < 6) {
      await notion('pages/' + page.id, 'PATCH', { properties: { '운영 메모': text('확정 명단에서 제외됨') } });
      changes++;
    }
  }
  const result = { confirmed: members.length, waiting, rows: byKey.size, missing, changes, due: dueEntries.length, mails: 0 };
  let agendaData;
  let website = new Map();
  if ([...agendaEntries, ...(dryRun ? [] : dueEntries)].some(e => [0, 1, 2, 4, 5].includes(e.index))) {
    try {
      agendaData = await cohortData(db, config, 'agenda_data');
      let profiles = [];
      try { profiles = await cohortData(db, config, 'meeting_progress'); }
      catch { result.progress = '확인 필요'; }
      website = readWebsite(agendaData.groups, profiles, members, cases);
    } catch { result.website = '확인 필요'; }
  }
  async function checkMeetingAgenda() {
    let allMembers;
    const { applications, groups: webGroups } = agendaData ?? await cohortData(db, config, 'agenda_data');
    if (dailyAgenda) {
      allMembers = await query(MEMBERS);
      const memberGroups = new Map();
      for (const [group, participants] of roster) {
        const first = group.sessions[0];
        const match = first && scheduledGroup(webGroups, groupLabel(group), first, 1);
        if (match) for (const member of participants) memberGroups.set(member.id, match.id);
      }
      const { notices, unmatched } = admissionReminders(allMembers, applications.filter(a => isDailyRecipient(a.name)), webGroups, now, COHORT, memberGroups);
      for (const member of allMembers) {
        const name = readText(member.properties['이름']);
        if (!isDailyRecipient(name)) continue;
        const note = notices.get(member.id);
        const reason = connections.get(member.id);
        if (reason) {
          const action = reason === '모임 미정' ? note?.action || '승인된 신청서의 선택 일정과 회원 명단을 대조해 모임을 지정하세요.' :
            '모임 구성표의 모임 이름·회차 날짜·시간과 회원 명단을 대조하세요.' + (note ? '\n' + note.action : '');
          warnings.push('모임 연결 확인 · ' + name + ' · ' + reason + '\n' + action + '\n회원 명단 · ' + member.url);
        } else if (note && !note.waiting) warnings.push('가입 진행 · ' + name + ' · ' + note.action + '\n회원 명단 · ' + member.url);
      }
      warnings.push(...unmatched);
    }
    const snapshotKey = PREFIX + 'announced-schedules';
    const previous = dailyAgenda ? await state(snapshotKey) || {} : {};
    const snapshots = { ...previous };
    const groups = [];
    for (const g of teams) {
      const participants = (roster.get(g) || []).filter(m => !skipsMeetingNotices(m));
      const guide = participants.filter(m => select(m.properties, '역할') === '가이드').map(m => readText(m.properties['이름'])).join(', ');
      const candidates = webGroups.filter(w => w.name === g.name || (g.weekday && team(w.name) === g.weekday));
      const matches = candidates.length > 1 ? candidates.filter(w => w.talk_meetings.some(m => g.sessions.some(s => s?.start === Date.parse(m.starts_at)))) : candidates;
      const webGroup = matches.length === 1 ? matches[0] : null;
      for (const [i, schedule] of g.sessions.entries()) {
        if (!schedule) { warnings.push('모임 날짜·시간 확인 · ' + g.name + ' ' + (i + 1) + '회차'); continue; }
        const round = i + 1;
        const announced = participants.filter(m => {
          const row = byKey.get(PREFIX + m.id + ':' + round);
          return [0, 1, 2].some(stage => row?.properties[DUE[stage]]?.checkbox) || (round === 1 && m.properties['첫 모임 준비 안내 완료 (7번)']?.checkbox);
        }).map(m => readText(m.properties['이름'])).filter(isDailyRecipient).sort();
        const web = webGroup && { group: webGroup, meeting: webGroup.talk_meetings.find(m => m.week_number === 2 * round - 1) };
        const names = participants.filter(m => select(m.properties, '역할') !== '가이드').map(m => readText(m.properties['이름'])).sort();
        const venue = scheduledGroup(webGroups, groupLabel(g), schedule, round)?.talk_meetings.find(m => m.week_number === 2 * round - 1)?.venue?.trim();
        const warning = venueWarning(schedule, web?.meeting?.venue?.trim() || web?.group.venue?.trim());
        const group = { schedule, round, guide, web, venue: warning ? undefined : venue, warning, announced, names, heading: heading(groupLabel(g), round, schedule) };
        if (warning && schedule.end >= now) warnings.push('장소 확인 · ' + group.heading + '\n' + warning);
        const key = schedule.teamId + ':' + round;
        if (dailyAgenda) snapshots[key] = compareMeeting(group, previous[key], now);
        groups.push({ ...group, change: snapshots[key]?.change });
      }
    }
    if (!dryRun) await watchMeetingChanges({ config, groups, now, dailySent, state, save, send });
    if (!dailyAgenda && !dryRun) {
      const published = groups.filter(g => g.schedule.end >= now && publishedVenue(g.venue));
      const keys = published.map(g => g.schedule.teamId + ':' + g.schedule.start).sort().join(',');
      if (keys && keys !== (await state(PREFIX + 'published-venues'))?.keys) {
        await meetingAgenda({ config, day, groups: published, query, ensurePage, notion, venuesOnly: true });
        await save(PREFIX + 'published-venues', { keys });
      }
    }
    if (dailyAgenda) {
      if (!dryRun && JSON.stringify(previous) !== JSON.stringify(snapshots)) await save(snapshotKey, snapshots);
      if (!groups.length && (members.length || applications.length)) warnings.push('모임 일정표에서 회차 날짜와 시간을 확인하세요.');
      const messages = [];
      const notices = new Map();
      const covered = new Set();
      for (const e of agendaEntries) {
        const name = readText(e.member.properties['이름']);
        covered.add(e.page.id + ':' + DUE[e.index]);
        const output = draftFor(e, templates, now, website, party, config);
        if (!output) continue;
        const label = e.index === 1 ? '전원 장소 안내 · 미작성자 마감 알림' : e.index === MIDPOINT_REVIEW ? '중간 후기 요청' : DUE[e.index];
        const expired = now >= e.end;
        const action = expired ? '발송 이력을 확인하세요. 이미 보냈다면 체크만 하고, 기한이 지난 문자는 다시 보내지 마세요.' :
          [output.reason, output.followUp, output.draft].filter(Boolean).join('\n');
        const group = heading(e.group, e.round, e.schedule);
        const key = JSON.stringify([e.due, group, e.index]);
        if (!notices.has(key)) notices.set(key, { day: koreanDay(e.due), heading: group, expired, index: e.index, start: e.schedule?.start ?? e.due, group: e.group, time: timeLabel(e.due),
          venue: e.index === 1 && !output.reason ? website.get(e.member.id + ':' + e.round)?.venue : null, label, entries: [] });
        notices.get(key).entries.push({ name, action, audience: output.audience, url: e.page.url });
      }
      for (const { day, heading, label, entries, expired, index, group, start, time, venue } of notices.values()) {
        const names = entries.map(e => e.name).sort((a, b) => a.localeCompare(b, 'ko'));
        const drafts = new Map();
        for (const e of entries) {
          const draft = entries.length > 1 && e.name ? e.action.replaceAll(e.name + '님', '[이름]님') : e.action;
          if (!drafts.has(draft)) drafts.set(draft, { recipients: [], audience: e.audience });
          drafts.get(draft).recipients.push(e.name);
        }
        const details = [...drafts].sort(([a], [b]) => a.length - b.length).map(([draft, { recipients, audience: kind }], i) => {
          const audience = drafts.size > 1 ? (i + 1) + '. ' + recipients.sort((a, b) => a.localeCompare(b, 'ko')).join(', ') + (kind ? ' · ' + kind : '') + '\n\n' : '';
          return audience + draft;
        });
        const link = entries.length === 1 ? entries[0].url : 'https://app.notion.com/p/' + (split ? config.roots[0][0] : '41caf476cad58120aed2fb765fd3881a');
        const title = MESSAGE_KEYS[index] + '번 · ' + time + ' ' + label + ' (' + names.join(', ') + ')';
        const summary = time + ' · ' + MESSAGE_KEYS[index] + '번 · ' + group + ' ' + label + ' (' + names.length + '명)';
        const body = expired ? group + ' ' + title + '\n' + entries[0].action + '\n' + link :
          title + (venue ? '\n' + venue : '') + '\n\n' + details.join('\n\n') + '\n\n발송 확인 · ' + link;
        messages.push({ day, heading, start, expired, index, summary, body,
          notice: time + ' · ' + MESSAGE_KEYS[index] + '번 · ' + label + ' (' + names.length + '명)' });
      }
      const sections = await meetingAgenda({ config, day, groups, messages, warnings, query, ensurePage, notion, preview: dryRun });
      // 웹에 남은 이전 모임은 제외하고 확정 참여자가 있는 운영 일정만 브리핑한다.
      const starts = groups.filter(g => g.names.length).map(g => new Date(g.schedule.start).toISOString());
      await dailyAgenda(sections.text, allMembers, { ...sections, covered, starts }, applications, webGroups);
    }
  }
  if (dailyAgenda || dailySent) {
    try { await checkMeetingAgenda(); } catch (error) {
      if (dryRun) throw error;
      result.agendaError = error.message;
    }
  }
  try {
    await syncNoticeBoard({ config, batches: boardBatches, day, query, ensurePage, notion, state, save });
  } catch (error) {
    result.agendaError = [result.agendaError, '문자 발송 현황판 · ' + error.message].filter(Boolean).join(' / ');
  }
  if (dryRun || !dueEntries.length) return result;
  const batches = new Map();
  for (const entry of dueEntries) {
    const output = draftFor(entry, templates, now, website, party, config);
    if (!output) continue;
    const key = `${PREFIX}${entry.group}:${entry.round}:${entry.index}:${entry.due}:${entry.schedule?.start ?? ''}`;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push({ ...entry, ...output });
  }
  for (const [key, batch] of batches) {
    const marker = 'cohort-alert:' + key;
    const current = await state(marker) || { sent: {}, sequence: 0 };
    const entries = batch.filter(e => current.sent[e.member.id] !== 'ready' && (!e.reason || !current.sent[e.member.id]));
    const pending = current.pending;
    if (pending) {
      await send(pending.key, pending.subject, pending.body);
      await save(marker, { sequence: current.sequence, sent: { ...current.sent, ...pending.targets } });
      result.mails++;
      continue;
    }
    if (!entries.length) continue;
    const [{ index, due, round, group }] = entries;
    const stageLabel = index === MIDPOINT_REVIEW ? '중간 후기 요청' : index === 1 ? '전원 장소 안내 · 미작성자 마감 알림' : DUE[index];
    const timingLabel = index === MIDPOINT_REVIEW ? '4주차' : round ? `${round}회차` : '';
    const subject = ['[READ ME] ' + COHORT, group, timingLabel, stageLabel].filter(Boolean).join(' ');
    const body = entries.map(e => emailBody(
      e.reason ? `확인 필요 · ${e.reason}${e.followUp ? ` ${e.followUp}` : ''}` : `아래 문자를 직접 보내고 노션의 ‘${DUE[index]}’에 체크하세요.${e.followUp ? ` ${e.followUp}` : ''}`,
      e.draft, `보낸 뒤 ‘${DUE[index]}’에 체크하세요.`, `문자 원문\n${MESSAGE_DOCUMENT_URL}`, e.page.url,
      `${readText(e.member.properties['이름'])} · ${stageLabel}\n발송 예정 ${when(due)}${e.schedule ? `\n모임 ${when(e.schedule.start)}` : ''}`
    )).join('\n\n────────\n\n');
    const targets = Object.fromEntries(entries.map(e => [e.member.id, e.reason ? 'review' : 'ready']));
    const sequence = current.sequence + 1;
    const mailKey = key + ':' + sequence;
    await save(marker, { ...current, sequence, pending: { key: mailKey, subject, body, targets } });
    await send(mailKey, subject, body);
    await save(marker, { sequence, sent: { ...current.sent, ...targets } });
    result.mails++;
    checkTime();
  }
  return result;
}
