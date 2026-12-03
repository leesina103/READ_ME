import { MeetingVenue } from "@/components/MeetingVenue";
import Link from "next/link";
import { groupMeetingTime, type GroupMeeting } from "@/lib/membership/groupSelection";

export function MembershipGroupDetails({ hostName, hostStyle, guideHref, venue, durationMinutes, meetings, compact = false, application = false, showNextMeeting = false }: {
  hostName: string; hostStyle?: string; guideHref?: string; venue: string; durationMinutes: number; meetings: GroupMeeting[]; compact?: boolean; application?: boolean; showNextMeeting?: boolean;
}) {
  const times = [...new Set(meetings.map((meeting) => groupMeetingTime(meeting.starts_at, durationMinutes, true)))];
  const next = showNextMeeting ? meetings.find(meeting => Date.parse(meeting.starts_at) >= Date.now()) : undefined;
  return <div className="min-w-0 break-words">
    {next && <div className="mb-5 rounded-2xl border border-[var(--line)] bg-[var(--cream)] px-5 py-4">
      <h3 className="text-sm font-semibold text-[var(--forest)]">다음 모임 · {Math.ceil(next.week_number / 2)}회차</h3>
      <time dateTime={next.starts_at} className="mt-1 block text-lg font-semibold">{groupMeetingTime(next.starts_at, durationMinutes)}</time>
      <p className="mt-2 whitespace-pre-line text-sm leading-6"><MeetingVenue venue={next.venue} /></p>
    </div>}
    {application && <div className="mb-3 grid gap-1 font-semibold text-[var(--ink)]">{times.map((time) => <p key={time}>{time}</p>)}</div>}
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2"><p className={application ? "m-0 text-sm leading-6" : "m-0 leading-5 font-semibold text-[var(--ink)]"}>가이드 {hostName || "미정"}</p>{guideHref && hostName && <Link href={guideHref} className="button button--subtle" aria-label={`가이드 ${hostName} 소개 보기`}>소개 보기 <span aria-hidden="true">→</span></Link>}</div>
    {!application && hostStyle && <div className="mt-3 border-l-2 border-[var(--line)] pl-3">
      <p className="text-xs font-semibold text-[var(--forest)]">가이드 소개</p>
      <p className="mt-1 whitespace-pre-line text-sm leading-7 text-[var(--muted)]">{hostStyle}</p>
    </div>}
    {!application && compact && <p className="mt-4 text-sm leading-6">장소 : {venue || "안내 준비 중"}</p>}
    {compact ? <div className="mt-1 grid gap-1 text-sm leading-6">{times.map((time) => <p key={time}>시간 : {time}</p>)}</div> : <ol className="mt-3 grid gap-2 text-sm leading-6" aria-label="전체 모임 일정">
      {meetings.map((meeting, index) => <li key={meeting.week_number}>
        <span className="mr-2 font-semibold text-[var(--forest)]">{index + 1}회차</span>
        <time dateTime={meeting.starts_at}>{groupMeetingTime(meeting.starts_at, durationMinutes)}</time>
        {!application && !showNextMeeting && <p className="whitespace-pre-line">장소 · {meeting.venue?.trim() || venue || "안내 준비 중"}</p>}
      </li>)}
    </ol>}
  </div>;
}
