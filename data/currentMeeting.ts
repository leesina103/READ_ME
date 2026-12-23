import { themeForCohort } from "@/data/cohortThemes";

const cohort = "1기";
const nextCohort = `${Number.parseInt(cohort, 10) + 1}기`;
export const instagramUrl = "https://www.instagram.com/readmebook_kr/";

const schedule = {
  duration: "8주",
  start: "시작일 추후 안내",
  cadence: "격주",
  offlineSessions: "4회",
  onlineSessions: "4회",
  sessionDuration: "3시간",
  groupTimes: "요일과 시간은 추후 안내",
  location: "확정 후 안내",
  groupSize: "4~6명",
  fee: "인터뷰 후 안내"
} as const;

// 활동 중인 기수와 공개 모집 기수를 구분합니다.
export const recruitmentTheme = themeForCohort(Number.parseInt(nextCohort));
const meetingTitle = `${nextCohort} 모집 안내`;

const interview = {
  duration: "20~30분",
  resultTiming: "1~2일"
} as const;

export const currentMeeting = {
  cohort,
  schedule,
  interview,
  membershipApplicationsOpen: true,
  nextCohort,
  newsMessage: "2기 인터뷰는 2027년 1월부터 진행합니다.",
  recruitingLabel: "모집 중",
  meetingTitle,
  meetingLabel: `${meetingTitle} 보기`,
  applyHref: "/interview/apply",
  applyLabel: `${nextCohort} 인터뷰 예약`,
  facts: [
    { label: "진행 기간", value: `${schedule.duration} · ${schedule.start}` },
    { label: "진행 주기", value: schedule.cadence },
    { label: "오프라인 토의", value: schedule.offlineSessions },
    { label: "온라인 실천·기록", value: schedule.onlineSessions },
    { label: "회차별 소요", value: schedule.sessionDuration },
    { label: "모임 시간", value: schedule.groupTimes },
    { label: "장소", value: schedule.location },
    { label: "그룹당 인원", value: schedule.groupSize }
  ],
  sessions: recruitmentTheme.sessions.map((session, index) => ({ order: index + 1, ...session }))
} as const;
