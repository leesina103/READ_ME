import "server-only";
import { currentMeeting } from "@/data/currentMeeting";
import { applicationClient } from "@/lib/supabase/application";
import { groupMeetingTime } from "./groupSelection";

type Schedule = {
  starts_at: string;
  groups: { region: string; minutes: number; meetings: { starts_at: string }[] }[];
};

const date = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", weekday: "long"
});

function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && hours + "시간", rest && rest + "분"].filter(Boolean).join(" ");
}

export async function recruitmentSchedule(preview?: string) {
  let schedule: Schedule | null = null;
  const sample = process.env.NODE_ENV === "development" && preview === "schedule";
  if (sample) {
    schedule = {
      starts_at: "2027-03-01T00:00:00+09:00",
      groups: [
        { region: "강남", minutes: 180, meetings: [{ starts_at: "2027-03-05T19:30:00+09:00" }] },
        { region: "사당", minutes: 180, meetings: [{ starts_at: "2027-03-06T15:00:00+09:00" }] }
      ]
    };
  } else {
    const result = await applicationClient()?.rpc("recruitment_schedule", { p_cohort: currentMeeting.nextCohort });
    if (result?.error) console.error("모집 일정 조회 실패", result.error.code);
    schedule = result?.data ?? null;
  }
  const start = schedule ? date.format(new Date(schedule.starts_at)) + " 시작" : currentMeeting.schedule.start;
  const groups = schedule?.groups ?? [];
  const times = groups.map(group => {
    const weekdays = new Set(group.meetings.map(m => groupMeetingTime(m.starts_at, group.minutes, true)));
    return weekdays.size === 1 ? [...weekdays][0] : group.meetings.map(m => groupMeetingTime(m.starts_at, group.minutes)).join(" · ");
  });
  const lines = [...new Set(groups.map((g, i) => times[i] + " · " + g.region))];
  const durations = [...new Set(groups.map(g => durationLabel(g.minutes)))];
  return { sample, start, lines, duration: durations.join(" / ") || currentMeeting.schedule.sessionDuration };
}
