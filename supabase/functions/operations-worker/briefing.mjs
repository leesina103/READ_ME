import { SITE, koreanDay } from './domain.mjs';
// 노션 자유 입력은 확인된 업무 어휘로만 구성된 경우에 한해 원래 제목을 쓴다.
const words = new Set(`
발제문 작성 아웃풋 질문에 답변 작성하기 가이드 피드백 받기 모임 장소 대관 및 예약 확인
금 토 멤버들에게 함께해 줘서 고맙다는 말과 새해 인사 보내기 미움받을 용기 말센스 사랑의 기술 자료 전달 질문
사전 안내 미작성자 마감 알림 문자 발송 회원 리뷰 전날 그룹 전체 OUTPUT 실천 기록 파티 사진 활용 방식 정하기
사진과 후기 게시 종료 후 이벤트 진행 마지막 날 선물 결정 다른 학교 에타에 모집 글 올리기 배정과 READ ME 홈페이지 도메인 등록
카카오 알림톡 도입 운영 문구 바꾸기 채널과 메시지 설정 페이지를 참여자 후기로 교체하기 사업자등록과 계좌 준비 인터뷰 연결 검증 간식 펜용 우드 트레이 구매
접근 결과 가입 신청서 제출 여부 입금 납부 회비 일정 확정 토의 문서 확인하기 마무리 요청 전 초대 초대장 통과 웹 링크 완료
실천과 초대 중간 온라인 현장 홍보글 알림톡 협업 홍보 준비물 인쇄 검토 독서 계정 유료 쇼츠 대기 공지
`.trim().split(/\s+/));

export function taskLabel(action) {
  const parts = action.split(/[\s·()[\]『』+\/]+/).filter(Boolean);
  if (parts.length && parts.every(p => words.has(p) || /^(?:[월화수목금토일]요일|\d{1,2}(?:-\d)?(?:기|회차|주차|번|분|개)|오전|오후|\d{1,2}:\d{2})$/.test(p))) return action;
  const topic = action.match(/사전 질문|장소 대관|발제문|인터뷰|가이드|입금|회원|가입|홍보|협업|후기|모임|준비물|온라인 질문|현장 준비|발송/);
  return (topic?.[0] || '현황판') + ' 업무 · 상세 메일 확인';
}

const checks = {
  7: 'D-7 · 장소 예약, 발제문, 사전 질문 공개',
  3: 'D-3 · 사전 질문 제출률, 준비물, 안내 문자',
  1: 'D-1 · 참석 현황, 인쇄물, 최종 준비',
  0: '당일 · 자리, 준비물, 진행 순서',
  '-1': 'D+1 · 후기 요청, 회고, 다음 회차 준비',
};

// 회사 계정에도 전달되므로 업무명, 초안, 오류 원문을 넣지 않는다.
export function briefing(day, starts, report, health, browser, agendaPending, errorCount) {
  const meetings = [];
  const format = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const times = starts.map(t => Date.parse(t));
  let nextShown = false;
  for (const time of [...new Set(times.filter(Number.isFinite))].sort((a, b) => a - b)) {
    const offset = (Date.parse(koreanDay(time)) - Date.parse(day)) / 86400000;
    if (offset < -1 || offset > 7) continue;
    if (checks[offset] || !nextShown) {
      meetings.push(format.format(time) + ' · ' + (checks[offset] || 'D-' + offset + ' · 사전 질문과 준비물 확인'));
    }
    if (offset >= 0) nextShown = true;
  }
  if (agendaPending || times.some(t => !Number.isFinite(t))) meetings.push('일부 일정 미확인 · 현황판 확인 필요');
  const failed = health.checks.filter(c => c.status !== 'passed');
  const browserOk = ['passed', 'skipped_recent_success'].includes(browser?.status);
  const status = [
    failed.length ? '서비스 점검 필요' : health.slots ? '신청 경로 정상' : '예약 가능 시간 없음',
    browserOk ? '브라우저 통과' : '브라우저 확인 필요',
    '자동화 오류 ' + errorCount + '건',
  ];
  const suggestion = failed.length ? '신청 화면을 확인한 뒤 모집 링크를 공유하세요.'
    : !report ? '현황판에서 누락된 업무를 확인하세요.'
    : report.overdue ? '기한이 지난 업무 ' + report.overdue + '건의 처리 일정을 정하세요.'
    : report.today ? '오늘 마감인 업무의 처리 순서를 정하세요.' : '다음 모임 준비물의 담당자를 확인하세요.';
  return [
    '오늘의 운영 요약',
    report ? `기한 지남 ${report.overdue}건 · 오늘 마감 ${report.today}건 · 다음 7일 ${report.dated - report.overdue - report.today}건` : '미완료 업무 집계 미확인',
    '모임 준비 · ' + (meetings.join('\n') || '이번 주 점검할 모임 없음'),
    '서비스 점검 · ' + status.join(' · '),
    ...failed.map(c => c.name + ' · ' + c.reason),
    '오늘의 제안 · ' + suggestion,
    '예약 화면 보기 ' + SITE + '/interview/apply',
    '인터뷰 관리 ' + SITE + '/admin/interviews',
  ].join('\n');
}
