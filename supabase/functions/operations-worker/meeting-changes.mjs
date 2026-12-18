import { koreanDay, when } from './domain.mjs';
import { publishedVenue } from './meeting-agenda.mjs';

import { first } from './cohorts.mjs';
import { MESSAGE_DOCUMENT_URL } from './message-templates.mjs';

const compact = value => (value || '').normalize('NFC').replace(/\s+/g, '').toLowerCase();

export function matchDocumentVenues(venues, cohort, sessionSets) {
  for (const sessions of sessionSets) {
    sessions.forEach((schedule, i) => {
      if (!schedule) return;
      const day = koreanDay(schedule.start);
      const [, month, date] = day.split('-').map(Number);
      const matches = venues.filter(v => v.cohort === cohort && v.round === i + 1 && v.month === month && v.day === date);
      if (!matches.length) return;
      const venue = matches[0];
      const teams = sessionSets.filter(set => set[i] && koreanDay(set[i].start) === day);
      if (matches.length !== 1 || teams.length !== 1 || !venue.address || venue.weekday !== '일월화수목금토'[new Date(day).getUTCDay()]) {
        schedule.venueIssue = '구글 문서에서 모임별 날짜·요일과 장소명·주소를 확인해 주세요.';
      } else {
        schedule.confirmedVenue = venue.name + '\n' + venue.address;
      }
    });
  }
}

export function venueWarning(schedule, webPlace) {
  if (schedule.venueIssue) return schedule.venueIssue + '\n' + MESSAGE_DOCUMENT_URL;
  const venue = schedule.confirmedVenue;
  if (!venue) return '';
  const differences = [];
  if (compact(webPlace) !== compact(venue)) differences.push('홈페이지 · ' + (webPlace || '장소 미등록 또는 모임 연결 확인 필요'));
  const notion = compact(schedule.place);
  if (notion && ![venue, ...venue.split('\n')].some(part => compact(part) === notion)) differences.push('노션 모임 구성 · ' + schedule.place);
  return differences.length ? ['구글 문서 확정 장소 · ' + venue, ...differences, '안내 전에 구글 문서와 다른 항목을 확인해 주세요.', MESSAGE_DOCUMENT_URL].join('\n') : '';
}

const sourceFields = {
  start: '노션 시작', end: '노션 종료', place: '노션 장소',
  webStart: '회원 화면 시작', webEnd: '회원 화면 종료', webPlace: '회원 화면 장소'
};

function changeMail({ heading, names, guide, old, current, changed, copied, mismatches, day }) {
  const clock = value => {
    if (value == null) return '미정';
    if (koreanDay(value) !== day) return when(value);
    const [h, m] = new Date(value + 9 * 3600000).toISOString().slice(11, 16).split(':').map(Number);
    return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + '시' + (m ? ' ' + m + '분' : '');
  };
  const summary = [], explanation = [], steps = [], sms = [];
  let needsConfirmation = false;
  for (const [local, site, label] of [['place', 'webPlace', '장소'], ['start', 'webStart', '시작 시간'], ['end', 'webEnd', '종료 시간']]) {
    const show = value => local === 'place' ? (value || '미정').replace(/\s*\n\s*/g, ' · ') : clock(value);
    const edits = [local, site].filter(f => changed.includes(f) && !copied.has(f));
    const mismatch = mismatches.includes(local);
    if (edits.length) {
      const f = edits[0];
      const transition = show(old[f]) + ' → ' + show(current[f]);
      summary.push(label + ' 변경' + (edits.length === 2 && mismatch ? '' : ' · ' + transition));
      for (const side of edits) {
        if (side === site && edits.length === 2 && !mismatch && show(old[site]) === show(old[local]) && show(current[site]) === show(current[local])) continue;
        const where = edits.length === 2 && !mismatch && side === local ? '노션과 회원 화면' : side === local ? '노션' : '회원 화면';
        explanation.push(where + '에서 ' + label + (local === 'place' ? '가' : '이') + ' 바뀌었습니다. ' + show(old[side]) + ' → ' + show(current[side]));
      }
      if (current[f] == null || current[f] === '' || (mismatch && edits.length === 2)) needsConfirmation = true;
      if (local === 'place') sms.push('모임 장소가 바뀌었어요. 새 장소는 ‘' + show(current[f]) + '’입니다.');
      else if (old[f] != null && current[f] != null) {
        const time = show(current[f]);
        sms.push(label + '이 ' + show(old[f]) + '에서 ' + time + (time.endsWith('분') ? '으로 ' : '로 ') + (current[f] > old[f] ? '늦춰졌어요.' : '앞당겨졌어요.'));
      }
      else sms.push('새로 정해진 ' + label + '은 ' + show(current[f]) + '입니다.');
    }
    if (!mismatch) continue;
    explanation.push('회원이 ‘내 모임’에서 보는 ' + label + (local === 'place' ? '는' : '은') + ' ‘' + show(current[site]) + '’입니다.');
    const detail = local === 'place' ? '장소와 정확한 주소를' : label + '을';
    if (edits.length === 1 && current[edits[0]] && edits[0] === local) {
      steps.push('최종 ' + label + '부터 확인해 주세요. 노션에 적힌 내용(' + show(current[local]) + ')이 맞으면 회원의 ‘내 모임’에 ' + detail + ' 반영해 주세요.');
    } else if (edits.length === 1 && current[site] && edits[0] === site) {
      steps.push('회원 화면에 표시된 내용(' + show(current[site]) + ')이 최종 ' + label + '인지 확인하고, 맞으면 노션 일정표에도 반영해 주세요.');
    } else {
      steps.push('노션의 ' + label + '(' + show(current[local]) + ')과 회원 화면을 대조해 확정된 내용으로 두 곳을 맞춰 주세요.');
      needsConfirmation = true;
    }
  }
  if (changed.every(f => f === 'place' || f === 'webPlace') && current.start === current.webStart && current.end === current.webEnd) {
    const same = '시작 시간은 ' + clock(current.start) + ' 그대로예요.';
    explanation.push(same);
    sms.push(same);
  }
  steps.push('회원(' + (names.join(', ') || '명단 확인 필요') + ')과 담당 가이드(' + (guide || '배정 확인 필요') + ')에게 알려 주세요.');
  const group = heading.split(' · ')[0];
  const subject = '[READ ME] 오늘 ' + group + ' ' + summary.join(' / ');
  const draft = needsConfirmation ? '최종 장소와 시간을 두 화면에 반영한 뒤, 확정한 내용으로 문자를 작성해 주세요.' :
    [group + ' 안내드려요.', ...sms, '출발 전에 ‘내 모임’에서 최신 안내를 확인해 주세요.'].join('\n');
  return { subject, body: [heading, '', ...explanation, '', '지금 할 일', ...steps.map((s, i) => (i + 1) + '. ' + s), '', needsConfirmation ? '문자 보내기 전' : '확정 후 보낼 문자 예시', draft].join('\n') };
}

export async function watchMeetingChanges({ config = first, groups, now, dailySent, state, save, send }) {
  const day = koreanDay(now);
  const watchKey = 'cohort:' + config.number + ':intraday-meetings';
  const previous = await state(watchKey) || { meetings: {}, pending: [], sequence: 0 };
  const next = { meetings: { ...previous.meetings }, pending: [...previous.pending], sequence: previous.sequence };
  for (const { schedule, round, web, guide, names, heading, warning } of groups) {
    const key = schedule.teamId + ':' + round;
    const old = previous.meetings[key];
    const webStart = web?.meeting ? Date.parse(web.meeting.starts_at) : null;
    const current = { start: schedule.start, end: schedule.end, place: schedule.place.trim(),
      webStart, webEnd: webStart != null && web.group.duration_minutes ? webStart + web.group.duration_minutes * 60000 : null,
      webPlace: (web?.meeting?.venue || web?.group.venue || '').trim() };
    next.meetings[key] = current;
    if (warning && schedule.end >= now) {
      current.warning = warning;
      if (dailySent && old?.warning !== warning) {
        next.pending.push({ key: watchKey + ':' + (++next.sequence), subject: '[READ ME] 장소 확인 · ' + heading,
          body: heading + '\n\n' + warning });
      }
    }
    if (!old || !dailySent || ![old.start, current.start, old.webStart, current.webStart].some(t => t != null && koreanDay(t) === day)) continue;
    const firstVenue = !publishedVenue(old.webPlace) && publishedVenue(current.webPlace);
    const changed = Object.keys(sourceFields).filter(field => current[field] !== old[field] && !(firstVenue && field === 'webPlace') &&
      !(field === 'place' && (schedule.confirmedVenue || warning)) && !(field === 'webPlace' && warning));
    const sync = { ...old.sync };
    const copied = new Set();
    const mismatches = [];
    for (const [local, site] of [['start', 'webStart'], ['end', 'webEnd'], ['place', 'webPlace']]) {
      if (local === 'place' && (schedule.confirmedVenue || warning)) continue;
      // 회원 화면에는 같은 장소 이름 뒤에 상세 주소가 붙을 수 있습니다.
      const equal = local === 'place' ? current.place && [current.webPlace, current.webPlace.split('\n')[0].trim()].includes(current.place) : current[local] === current[site];
      if (equal) {
        const newAddress = local === 'place' && changed.includes(site) && current.webPlace.split('\n').slice(1).join('\n') !== old.webPlace.split('\n').slice(1).join('\n');
        if (!newAddress && changed.includes(sync[local]) && !(changed.includes(local) && changed.includes(site))) copied.add(sync[local]);
        delete sync[local];
        continue;
      }
      if (changed.includes(local)) sync[local] = changed.includes(site) ? null : site;
      else if (changed.includes(site)) sync[local] = local;
      mismatches.push(local);
    }
    if (Object.keys(sync).length) current.sync = sync;
    if (!changed.some(f => !copied.has(f))) continue;
    const mail = changeMail({ heading, names, guide, old, current, changed, copied, mismatches, day });
    next.pending.push({ key: watchKey + ':' + (++next.sequence), ...mail });
  }
  if (JSON.stringify(previous) !== JSON.stringify(next)) await save(watchKey, next);
  while (next.pending.length) {
    const mail = next.pending[0];
    await send(mail.key, mail.subject, mail.body);
    next.pending = next.pending.slice(1);
    await save(watchKey, next);
  }
}

export function compareMeeting(group, previous, now) {
  const { schedule, web, guide, announced } = group;
  const details = {
    '운영 일정': when(schedule.start) + ' ~ ' + when(schedule.end),
    '운영 장소': schedule.place || '미정',
    '회원 화면 일정': web?.meeting ? when(web.meeting.starts_at) + (web.group.duration_minutes ? ' · ' + web.group.duration_minutes + '분' : '') : '연결 확인',
    '회원 화면 장소': web?.meeting?.venue || web?.group.venue || '미정',
    '가이드': guide || '배정 확인',
    '웹 가이드 배정': web?.group.guide_assignments?.map(g => g.user_id).sort().join(',') || ''
  };
  // 지역만 표시되다가 처음 주소가 게시되면 8-1번과 8-2번에서 안내합니다.
  const firstVenue = !publishedVenue(previous?.details['회원 화면 장소']) && publishedVenue(details['회원 화면 장소']);
  const changed = previous ? Object.keys(details).filter(k => previous.details[k] !== details[k] && !(firstVenue && k === '회원 화면 장소') &&
    !(k === '운영 장소' && (schedule.confirmedVenue || group.warning)) && !(k === '회원 화면 장소' && group.warning)) : [];
  let change = previous?.change ?? null;
  if (changed.length && (announced.length || previous.announced.length) && Math.max(schedule.end, previous.end) >= now) {
    const targets = [...new Set([...previous.announced, ...announced])].join(', ');
    const updates = changed.map(k => k === '웹 가이드 배정' ? '웹 가이드 배정 변경' : k + ' · ' + previous.details[k] + ' → ' + details[k]);
    const day = koreanDay(now);
    change = { day, label: '변경 안내 확인', key: ['meeting-prep', schedule.teamId, group.round, 'change', now].join(':'),
      action: updates.join('\n') + '\n현재 운영 일정 · ' + details['운영 일정'] + '\n회원 화면 장소 · ' + details['회원 화면 장소'] + '\n담당 가이드 · ' + details['가이드'] +
        '\n기존 안내 대상(' + targets + ')과 담당 가이드에게 실제 전달한 내용을 대조하고 변경 사항을 안내하세요.' +
        (changed.some(k => k.includes('일정')) ? ' 질문 공개일·작성 마감과 발송 예정일도 확인하세요.' : '') };
  }
  return { details, announced, end: schedule.end, change };
}
