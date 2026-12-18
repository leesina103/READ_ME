import { currentTheme } from "@/data/themes";

const cohort = "1기";
const recruiting: boolean = false;
const nextCohort = `${Number.parseInt(cohort, 10) + 1}기`;
export const instagramUrl = "https://www.instagram.com/readmebook_kr/";

const schedule = {
  duration: "8주",
  start: "2026년 12월 셋째 주 시작",
  cadence: "격주",
  offlineSessions: "4회",
  onlineSessions: "4회",
  sessionDuration: "3시간",
  groupTimes: "금요일 19:30~22:30 · 토요일 15:00~18:00",
  location: "강남 또는 사당 · 상세 장소는 확정 후 안내",
  groupSize: "4~6명",
  fee: "인터뷰 후 안내"
} as const;

const meetingTitle = recruiting ? `${cohort} 모집 안내` : `${cohort} 모임 안내`;

const interview = {
  duration: "20~30분",
  resultTiming: "1~2일"
} as const;

export const currentMeeting = {
  cohort,
  schedule,
  interview,
  recruiting,
  membershipApplicationsOpen: true,
  nextCohort,
  newsMessage: `${nextCohort} 모집 소식은 인스타그램에서 전해드릴게요.`,
  recruitingLabel: "모집중",
  meetingTitle,
  meetingLabel: `${meetingTitle} 보기`,
  applyHref: recruiting ? "/interview/apply" : instagramUrl,
  applyLabel: recruiting ? "인터뷰 예약하기" : `${nextCohort} 소식 받기`,
  facts: [
    { label: "진행 기간", value: `${schedule.duration} · ${schedule.start}` },
    { label: "진행 주기", value: schedule.cadence },
    { label: "신년 휴식", value: "1/1(금)·1/2(토) 휴식 · 1/8(금)·1/9(토)부터 재개 (휴식 1주 별도)" },
    { label: "오프라인 토의", value: schedule.offlineSessions },
    { label: "온라인 실천·기록", value: schedule.onlineSessions },
    { label: "회차별 소요", value: schedule.sessionDuration },
    { label: "모임 시간", value: schedule.groupTimes },
    { label: "장소", value: schedule.location },
    { label: "그룹당 인원", value: schedule.groupSize }
  ],
  sessions: currentTheme.sessions.map((session, index) => ({ order: index + 1, ...session }))
} as const;
