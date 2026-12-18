import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import { seasonWeeksForCohort, type SeasonWeek } from "@/data/seasonWeeks";
import { formatTalkWeekOpenDate } from "@/lib/membership/talkSchedule";
import { writingNotice, type TalkSchedule } from "@/lib/membership/talkDeadlines";

type SeasonWeekListProps = {
  cohortNumber: number;
  readOnly?: boolean;
  canPreviewAllWeeks?: boolean;
  showIntroduction?: boolean;
  schedule?: TalkSchedule[];
};

function WeekSummary({ weekItem, locked }: { weekItem: SeasonWeek; locked: boolean }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 min-[821px]:flex-nowrap min-[821px]:gap-4">
      <span className={`shrink-0 text-sm font-semibold min-[821px]:w-12 ${locked ? "text-[var(--muted)]" : "text-[var(--forest)]"}`}>{weekItem.week}주차</span>
      <span
        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide ${
          locked
            ? "bg-[var(--sand)]/30 text-[var(--muted)]"
            : weekItem.type === "input"
              ? "bg-[var(--sage)]/50 text-[var(--forest)]"
              : "bg-[var(--sand)]/40 text-[var(--muted)]"
        }`}
      >
        {weekItem.type === "input" ? "사전 질문" : "실천 & OUTPUT"}
      </span>
      <span className="min-w-0 basis-full break-keep text-[15px] [overflow-wrap:anywhere] min-[821px]:basis-auto min-[821px]:truncate">
        {weekItem.type === "input" ? (
          <>{weekItem.sessionTitle} — 『{weekItem.book}』</>
        ) : (
          <><strong className="font-semibold">{weekItem.sessionTitle}</strong> 실천 기록</>
        )}
      </span>
    </div>
  );
}

export function SeasonWeekList({ cohortNumber, readOnly = false, canPreviewAllWeeks = false, showIntroduction = true, schedule = [] }: SeasonWeekListProps) {
  const seasonWeeks = seasonWeeksForCohort(cohortNumber);
  const now = Date.now();

  return (
    <ol className="border-t border-[var(--line)]">
      {showIntroduction && <li className="border-b border-[var(--line)]">
        <Link href={`/membership/talk/${cohortNumber}/0`} className="first-meeting-link">
          <span className="first-meeting-link__label">첫 만남</span>
          <span className="first-meeting-link__copy"><strong>나를 소개해요</strong><small>첫 모임 전에 작성하고 동료들의 소개를 읽어보세요.</small></span>
          <ArrowRight size={16} className="shrink-0 text-[var(--forest)]" aria-hidden="true" />
        </Link>
      </li>}
      {seasonWeeks.map((weekItem) => {
        const timing = schedule.find((item) => item.week_number === weekItem.week);
        const opensAt = timing?.opens_at ? new Date(timing.opens_at) : null;
        const locked = !readOnly && !canPreviewAllWeeks && (opensAt === null || opensAt.getTime() > now);

        return (
          <li key={weekItem.week} className="border-b border-[var(--line)] last:border-b-0">
            {locked ? (
              <div className="flex min-h-14 flex-col items-start justify-between gap-2 pt-4 pb-2 text-[var(--muted)] min-[821px]:flex-row min-[821px]:items-center min-[821px]:gap-4 min-[821px]:pb-4">
                <WeekSummary weekItem={weekItem} locked />
                <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold">
                  <Lock size={13} aria-hidden="true" /> {opensAt ? `${formatTalkWeekOpenDate(opensAt)} 열림` : "일정 준비 중"}
                </span>
              </div>
            ) : (
              <Link
                href={`/membership/talk/${cohortNumber}/${weekItem.week}`}
                className="flex min-h-14 items-center justify-between gap-2 pt-4 pb-2 min-[821px]:gap-4 min-[821px]:pb-4"
              >
                <WeekSummary weekItem={weekItem} locked={false} />
                <ArrowRight size={16} className="shrink-0 text-[var(--muted)]" />
              </Link>
            )}
            {timing && !readOnly && <p className="pb-4 text-xs leading-6 text-[var(--muted)]">{writingNotice(timing, now)}</p>}
          </li>
        );
      })}
    </ol>
  );
}
