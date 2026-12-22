import Link from "next/link";
import { CohortScheduleCard } from "./CohortScheduleList";
import { ReapplySettings } from "./ReapplyAdmin";
import { currentMeeting } from "@/data/currentMeeting";
import { membershipInvitations, secondCohortPayment } from "@/data/membershipInvitation";
import type { CohortSchedule } from "@/lib/admin/cohorts";
import type { Terms } from "@/lib/membership/reapply";

export function cohortSelection(cohorts: CohortSchedule[], value?: string) {
  // 다음 기수는 활동 시작일을 정하기 전에도 모집 일정을 저장할 수 있습니다.
  const names = [...new Set([...cohorts.map(c => c.name), currentMeeting.nextCohort])]
    .sort((a,b) => parseInt(a) - parseInt(b));
  const selected = names.find(name => name === value + "기") ?? currentMeeting.nextCohort;
  return { names, selected, schedule: cohorts.find(c => c.name === selected) };
}

export function CohortTabs({ names, selected, base }: { names: string[]; selected: string; base: string }) {
  return <nav aria-label="기수 선택" className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-5">
    {[...names,"new"].map(name => <Link key={name} href={name === "new" ? base.replace(/tab=(groups|roster)/,"tab=cohorts") + "&cohort=new" : base + "&cohort=" + parseInt(name)}
      aria-current={selected === name ? "page" : undefined}
      className={selected === name ? "button button--primary" : "button button--ghost"}>
      {name === "new" ? "+ 기수 추가" : name}
    </Link>)}
  </nav>;
}

export function CohortSettings({ selected, schedule, settings, now, preview = false }: {
  selected: string; schedule?: CohortSchedule; settings: Terms[] | null; now: number; preview?: boolean;
}) {
  const adding = selected === "new";
  const first = membershipInvitations["1"];
  return <section key={selected} className="mt-8" aria-label="기수 관리">
    {!adding && <h2 className="mb-5 text-2xl font-semibold">{selected} 일정·가입 신청서 설정</h2>}
    <CohortScheduleCard cohort={schedule} suggestedName={adding ? "" : selected} now={now} preview={preview} />
    {!adding && <div className="mt-8">{!settings ? <p role="alert" id="reapply">모집 설정을 불러오지 못했습니다. 데이터베이스 적용 상태를 확인해 주세요.</p>
      : selected === "1기" && !settings.some(t => t.cohort === selected) ?
        <section className="space-y-3 rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-6">
          <h2 className="text-xl font-semibold">1기 초대장 설정</h2>
          <p>참가비 {first.fee}</p>
          <p className="break-words">{first.bank} · {first.account} · 예금주 {first.accountHolder}</p>
          <p className="whitespace-pre-line text-sm leading-7">{first.refundPolicy}</p>
          <p className="text-sm text-[var(--muted)]">1기 초대장에 사용한 정보입니다. 모집 기간과 회비는 2기부터 기수별로 설정합니다.</p>
        </section>
      : <ReapplySettings cohort={selected} defaults={secondCohortPayment} settings={settings} preview={preview} />}</div>}
  </section>;
}
