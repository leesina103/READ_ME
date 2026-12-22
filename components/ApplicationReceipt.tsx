import Link from "next/link";
import { Check } from "lucide-react";
import { groupMeetingTime, type MembershipGroupOption } from "@/lib/membership/groupSelection";

export type Receipt = {
  approved?: boolean;
  name: string;
  fee: number;
  group: Pick<MembershipGroupOption, "host_name" | "meetings" | "duration_minutes">;
};

export function ApplicationReceipt({ cohort, name, fee, group, returning, approved = false }: Receipt & { cohort: string; returning: boolean }) {
  const times = [...new Set(group.meetings.map(m => groupMeetingTime(m.starts_at, group.duration_minutes, true)))];
  const label = approved ? "참여" : "신청";
  const rows = [
    [label + " 기수", "READ ME " + cohort],
    [label + "자", name],
    [label + " 모임", times.join(" · ") || "일정 확인 중"],
    ["가이드", group.host_name || "미정"],
    ["모임 일정", group.meetings.map(m => new Date(m.starts_at).toLocaleDateString("ko-KR", {
      timeZone: "Asia/Seoul", month: "long", day: "numeric"
    })).join(" · ") || "일정 확인 중"],
    ["참가비", fee.toLocaleString("ko-KR") + "원 · 입금 확인 완료"]
  ];
  return <section id="receipt" aria-label={approved ? "참여 확정" : "신청 완료"} className="application-receipt scroll-mt-24 mx-auto max-w-xl break-keep [overflow-wrap:anywhere]">
    <div role="status">
      <span className="mb-5 inline-flex rounded-full bg-[var(--forest)] p-3 text-[var(--paper)]"><Check size={24} aria-hidden /></span>
      <h1 className="font-serif text-2xl font-medium tracking-tight sm:text-3xl">{cohort} {approved ? "참여가 확정됐어요." : (returning ? "재참여" : "가입") + " 신청이 완료되었어요."}</h1>
      <p className="mt-3 leading-7 text-[var(--muted)]">
        {approved ? "기존 계정을 그대로 사용해 주세요. 현재 기수가 끝나면 자동으로 전환됩니다." : <>신청서를 잘 받았어요. 운영자가 승인하면 문자로 {returning ? "참여 확정을 알려드릴게요." : "회원가입 방법을 안내해 드릴게요."}</>}
      </p>
    </div>
    <div className="my-6 rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-7">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <h3 className="text-lg font-semibold">{label} 내역</h3>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${approved ? "bg-[var(--forest)] text-[var(--paper)]" : "bg-[var(--sand)]"}`}>{approved ? "참여 확정" : "승인 대기"}</span>
      </div>
      <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-3 text-sm leading-6 sm:gap-x-10 sm:text-base">
        {rows.map(([label,value]) => <div key={label} className="contents"><dt className="text-[var(--muted)]">{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
    <p className="text-sm leading-6 text-[var(--muted)]">{label} 내용을 변경하려면 운영자에게 문의해 주세요.</p>
    <Link href={approved ? "/membership" : "/"} className="button button--primary mt-5">{approved ? "멤버십 홈으로 이동" : "홈으로 돌아가기"}</Link>
  </section>;
}
