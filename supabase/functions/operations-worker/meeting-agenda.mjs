import { first } from './cohorts.mjs';
import { SITE, done, koreanDay, readText, text, title } from './domain.mjs';

const firstRoundTeamsUsingBoard = new Set([
  '414af476-cad5-812e-8751-ff36c1132bf2', // 1기 금요일
  '414af476-cad5-813f-bad5-ef8b4f8b8e10' // 1기 토요일
]);
const discardedSaturdayChange = 'meeting-prep:414af476-cad5-813f-bad5-ef8b4f8b8e10:1:change:1796860800373';

export function publishedVenue(venue) {
  const [name, ...address] = (venue || '').trim().split('\n');
  return Boolean(name && address.some(line => line.trim()));
}

export function staffSteps(schedule, round, guide) {
  const prepareInBoard = round === 1 && firstRoundTeamsUsingBoard.has(schedule.teamId);
  return [
    [-7, '장소 예약 확인', '대관 예약과 이용 가능 시간을 확인하고 예약이 확정되면 완료로 표시하세요.'],
    ...(round === 1 ? [[-7, '가이드 접근 확인', (guide || '담당 가이드') + ' · 가이드가 직접 로그인해 담당 모임 명단과 공개된 사전 답변 화면을 열어 본 뒤 완료로 표시하세요. 담당 모임이 없으면 운영자가 승인·배정을 확인하세요. ' + SITE + '/guide']] : []),
    [-2, '장소 게시', '19시 문자 전에 내 모임에 확정 장소와 주소를 게시하고, 회원이 볼 안내를 확인하세요.']
  ].filter(([offset]) => !prepareInBoard || offset !== -7).map(([offset, label, action]) => ({
    day: koreanDay(schedule.start + offset * 86400000), label, action,
    key: ['meeting-prep', schedule.teamId, round, koreanDay(schedule.start), offset, label, ...(label === '가이드 접근 확인' ? [guide || '미배정'] : [])].join(':')
  }));
}

export async function meetingAgenda({ config = first, day, groups, messages = [], warnings = [], query, ensurePage, notion, preview, venuesOnly = false }) {
  const tasks = [...new Set(warnings)];
  const sharedTasks = tasks.length ? ['□ 모임 준비 경고 ' + tasks.length + '건 · 상세 메일 확인'] : [];
  const steps = groups.flatMap(group => [...staffSteps(group.schedule, group.round, group.guide), ...(group.change ? [group.change] : [])]
    .filter(step => step.label === '장소 게시' && publishedVenue(group.venue) ||
      !venuesOnly && step.day <= day && step.key !== discardedSaturdayChange).map(step => ({ ...step, group })));
  const tracked = steps.length ? await query(config.board, { property: '중복 방지 키', rich_text: { starts_with: 'meeting-prep:' } }) : [];
  const pages = new Map(tracked.map(p => [readText(p.properties['중복 방지 키']), p]));
  const coveredSteps = new Set(steps.map(step => step.key));
  for (const step of steps) {
    const { heading } = step.group;
    const published = step.label === '장소 게시' && publishedVenue(step.group.venue);
    let page = pages.get(step.key);
    if (page && done(page)) continue;
    if (published && page && !preview) {
      await notion('pages/' + page.id, 'PATCH', { properties: { '상태': { select: { name: '완료' } } } });
    }
    if (!page && !preview) page = await ensurePage(config.board, '중복 방지 키', step.key, {
      '할 일': title(heading + ' · ' + step.label), '운영 메모': text(step.action),
      '목표 마감일': { date: { start: step.day } }, '기수': { select: { name: config.label } },
      '상태': { select: { name: published ? '완료' : '대기' } }
    });
    if (published || (page && done(page))) continue;
    const { round, schedule } = step.group;
    const safe = staffSteps(schedule, round).find(s => s.label === step.label);
    sharedTasks.push('□ ' + round + '회차 · ' + koreanDay(schedule.start) + ' 모임 · ' + step.day + ' 기한 · ' +
      (safe ? safe.label + ' · ' + safe.action : '모임 변경 확인'));
    tasks.push('□ ' + heading + '\n' + (step.day < day ? '이전 미확인 (' + step.day + ') · ' : '오늘 · ') +
      step.label + ' · ' + step.action + (page ? '\n' + page.url : ''));
  }
  const drafts = [];
  for (const message of messages.sort((a, b) => a.start - b.start || a.index - b.index)) {
    const prefix = message.day < day ? '이전 미확인 (' + message.day + ') · ' : '오늘 · ';
    const section = message.heading + '\n' + prefix + message.body;
    sharedTasks.push('□ ' + message.day + ' · ' + (message.notice || '모임 안내') + (message.expired ? ' · 기한 지남' : ''));
    if (message.expired) tasks.push('□ ' + prefix + message.body);
    else {
      tasks.push('□ ' + message.summary);
      drafts.push(section);
    }
  }
  if (drafts.length) {
    const reminder = messages.some(m => !m.expired && m.index === 1) ? ' 발송 직전에 작성 여부를 다시 확인하고 미작성자에게만 마감 문구를 보내세요.' : '';
    drafts.unshift('대상별 문자 초안\n발송 전 [이름]을 받는 분의 이름으로 바꿔 주세요.' + reminder);
  }
  const body = [...tasks, ...drafts].join('\n\n') || '오늘 예정되거나 완료 확인이 남은 모임 업무가 없습니다.';
  return { text: body, tasks, sharedTasks, drafts, coveredSteps };
}
