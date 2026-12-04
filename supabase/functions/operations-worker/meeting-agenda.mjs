import { SITE, TASKS, done, koreanDay, readText, text, title } from './domain.mjs';

// 날짜는 한국 시간으로 비교하고, 모임 종료 직후 할 일도 당일 아침에 보여 줍니다.
export function staffSteps(schedule, round) {
  const week = round * 2 - 1;
  const link = SITE + '/membership/talk/1/' + (week + 1);
  return [
    [-2, '가이드 사전 답변 준비', '담당 가이드에게 전달하세요. “가이드 공간에서 담당 모임의 온라인 사전 질문과 지금 올라온 답변을 미리 읽어 주세요. 어느 답에서 대화를 시작할지, 책의 어떤 대목을 다시 물어볼지 생각해 와 주세요.”\n' + SITE + '/guide'],
    [-2, '장소 게시', '19시 문자 전에 내 모임에 확정 장소와 주소를 게시하고, 회원이 볼 안내를 확인하세요.'],
    [-1, '전날 준비', '장소 예약·입장 방법과 참석 인원을 확인하세요. 인원에 맞춰 발제문을 인쇄하고 책·필기구와 회차 준비물을 챙기세요. 가이드에게 최종 발제문과 진행 순서를 공유하고, 사전 질문 마감 뒤 올라온 답변도 확인해 달라고 전하세요.\n등록 장소 · ' + (schedule.place || '확인 필요') + '\n회차 준비물 · ' + (schedule.supplies || '확인 필요')],
    [0, '시작 전 현장 확인', '시작 전에 공간을 열고 좌석·발제문·준비물을 확인한 뒤 가이드와 진행 순서를 맞추세요.'],
    [0, '종료 직후 출석과 인사', '종료 직후 가이드와 실제 출석·결석을 기록하고 참석자에게 마무리 인사를 보내세요.\n문자 예시 · 오늘 함께 읽고 이야기 나눠 주셔서 고맙습니다. 오늘 대화에서 기억하고 싶은 한 가지를 일상에서도 떠올려 보세요.'],
    [1, (week + 1) + '주차 실천 기록 준비', '실천 기록 화면과 링크를 열어 보고 다음 월요일에 보낼 안내를 준비하세요. ' + link + (round < 4 ? '\n다음 회차 사전 질문과 선정 도서도 확인하세요.' : '\n8주차 기록 마감일과 기수 전체 후기 안내를 확인하세요.')]
  ].map(([offset, label, action]) => ({
    day: koreanDay(schedule.start + offset * 86400000), label, action,
    key: ['meeting-prep', schedule.teamId, round, koreanDay(schedule.start), offset, label].join(':')
  }));
}

export async function meetingAgenda({ day, groups, messages, warnings, query, ensurePage, preview }) {
  const lines = ['오늘 모임별로 할 일'];
  const steps = groups.flatMap(group => staffSteps(group.schedule, group.round)
    .filter(step => step.day <= day).map(step => ({ ...step, group })));
  const tracked = steps.length ? await query(TASKS, { property: '중복 방지 키', rich_text: { starts_with: 'meeting-prep:' } }) : [];
  const pages = new Map(tracked.map(p => [readText(p.properties['중복 방지 키']), p]));
  const items = [...messages];
  for (const step of steps) {
    const { heading } = step.group;
    let page = pages.get(step.key);
    if (!page && !preview) page = await ensurePage(TASKS, '중복 방지 키', step.key, {
      '참여자 이름': title(heading + ' · ' + step.label), '다음 행동': text(step.action),
      '상태': { status: { name: '할 일' } }
    });
    if (page && done(page)) continue;
    items.push({ heading, day: step.day, body: step.label + ' · ' + step.action +
      (page ? '\n처리 후 상태를 완료로 변경 · ' + page.url : '') });
  }
  for (const header of new Set(items.map(item => item.heading))) {
    lines.push('', header);
    for (const item of items.filter(i => i.heading === header).sort((a, b) => b.day.localeCompare(a.day))) {
      lines.push((item.day < day ? '이전 미확인 (' + item.day + ') · ' : '오늘 · ') + item.body);
    }
  }
  lines.push(...new Set(warnings));
  if (!items.length && !warnings.length) lines.push('오늘 예정되거나 완료 확인이 남은 모임 업무가 없습니다.');
  return lines.join('\n');
}
