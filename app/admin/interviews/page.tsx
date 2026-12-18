import type { Metadata } from "next";
import { AdminLinkCopyButton } from "@/components/AdminLinkCopyButton";
import { isUpcomingInterview } from "@/lib/interview/calendar";
import { currentMeeting } from "@/data/currentMeeting";
import { cohortNumberFromName } from "@/data/seasonWeeks";
import Link from "next/link";
import { ArrowLeft, CalendarClock, ChevronDown } from "lucide-react";
import { InterviewManagementLinkButton } from "@/components/InterviewManagementLinkButton";
import { InterviewSlotControls } from "@/components/InterviewSlotControls";
import { InterviewNoShowButton } from "@/components/InterviewNoShowButton";
import { requireAdmin, supabaseNotConfiguredMessage } from "@/lib/admin/access";
import { formatPhone, formatSeoulDate, formatSeoulDayHeading, formatSeoulTime, seoulDateKey } from "@/lib/admin/format";

export const metadata: Metadata = {
  title: "인터뷰 예약",
  robots: { index: false, follow: false }
};

type InterviewRow = {
  id: string;
  name: string;
  phone: string;
  status: "booked" | "cancelled";
  starts_at: string;
  created_at: string;
  cancelled_at: string | null;
  no_show: boolean;
};

function InterviewTable({ rows, showDate = false }: { rows: InterviewRow[]; showDate?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="text-xs text-[var(--muted)]">
          <tr>
            <th className="px-6 py-3 font-semibold">{showDate ? "일시" : "시간"}</th>
            <th className="px-4 py-3 font-semibold">이름</th>
            <th className="px-4 py-3 font-semibold">연락처</th>
            <th className="px-4 py-3 font-semibold">예약한 날</th>
            <th className="px-6 py-3 font-semibold">상태</th>
            <th className="px-4 py-3 font-semibold">예약 관리</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const cancelled = row.status === "cancelled";
            return (
              <tr key={row.id} className={`border-t border-[var(--line)] ${cancelled ? "bg-[color-mix(in_srgb,var(--error)_22%,var(--paper))] text-[var(--ink)] [&>td:nth-child(-n+4)]:line-through" : ""}`}>
                <td className="px-6 py-4 font-semibold">{showDate ? `${formatSeoulDate(row.starts_at)} ${formatSeoulTime(row.starts_at)}` : formatSeoulTime(row.starts_at)}</td>
                <td className="px-4 py-4">{row.name}</td>
                <td className="px-4 py-4"><a href={`tel:${row.phone}`} className={cancelled ? "text-inherit" : "text-[var(--forest)] underline-offset-4 hover:underline"}>{formatPhone(row.phone)}</a></td>
                <td className={`px-4 py-4 ${cancelled ? "" : "text-[var(--muted)]"}`}>{formatSeoulDate(row.created_at)}</td>
                <td className="px-6 py-4">
                  <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide ${cancelled ? "bg-[var(--error)] text-[var(--paper)]" : "bg-[var(--sage)]/50 text-[var(--forest)]"}`}>
                    {cancelled ? "예약 취소" : row.no_show ? "무단 불참" : showDate ? "지난 예약" : "예약"}
                  </span>
                </td>
                <td className="px-4 py-4">
                  <InterviewManagementLinkButton applicationId={row.id} name={row.name} />
                  {showDate && !cancelled && <InterviewNoShowButton id={row.id} name={row.name} marked={row.no_show} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function AdminInterviewsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const supabase = await requireAdmin("/admin/interviews");
  let interviews: InterviewRow[] = [];
  let loadError = "";

  if (!supabase) {
    loadError = supabaseNotConfiguredMessage;
  } else {
    const { data, error } = await supabase.rpc("admin_list_interview_applications");
    if (error) loadError = "인터뷰 예약을 불러오지 못했습니다. 데이터베이스 마이그레이션 적용 여부를 확인해 주세요.";
    else interviews = (data ?? []) as InterviewRow[];
  }

  const now = new Date();
  const nextGroups = supabase && currentMeeting.membershipApplicationsOpen
    ? await supabase.rpc("membership_group_options", { p_cohort: currentMeeting.nextCohort }) : null;
  const todayKey = seoulDateKey(now.toISOString());
  const { date } = await searchParams;
  const selectedDate = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= todayKey
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date) ? date : todayKey;
  const dayStart = Date.parse(`${selectedDate}T00:00:00+09:00`);
  const daySlots = supabase && await supabase.from("interview_slots").select("id, starts_at, is_open")
    .gte("starts_at", new Date(Math.max(now.getTime(), dayStart)).toISOString())
    .lt("starts_at", new Date(dayStart + 86400000).toISOString()).order("starts_at");
  const upcoming = interviews.filter((row) => isUpcomingInterview(row.starts_at, now));
  const past = interviews.filter((row) => !isUpcomingInterview(row.starts_at, now)).reverse();
  const upcomingBooked = upcoming.filter((row) => row.status === "booked").length;

  const groups = upcoming.reduce<{ key: string; heading: string; rows: InterviewRow[] }[]>((list, row) => {
    const key = seoulDateKey(row.starts_at);
    const group = list.find((item) => item.key === key);
    if (group) group.rows.push(row);
    else list.push({ key, heading: formatSeoulDayHeading(row.starts_at), rows: [row] });
    return list;
  }, []);

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-16 md:py-24">
      <Link href="/admin" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--muted)]">
        <ArrowLeft size={16} /> 운영자 공간으로 돌아가기
      </Link>
      <div className="mt-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow">INTERVIEW BOOKINGS</p>
          <h1 className="mt-5 font-serif text-4xl font-medium tracking-[-0.04em] sm:text-5xl">인터뷰 예약</h1>
          <p className="mt-4 max-w-2xl text-[var(--muted)]">예약된 인터뷰를 날짜별로 보여줍니다. 취소된 예약에는 취소선이 표시됩니다. 끝난 인터뷰는 다음 날부터 아래 지난 목록으로 이동합니다. 시간은 모두 한국 시간입니다.</p>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--muted)]">‘관리 링크 복사’를 눌러 예약자에게 문자로 보내 주세요. 예약자는 해당 링크에서 인터뷰 시작 전까지 일정을 변경·취소할 수 있습니다.</p>
          {currentMeeting.membershipApplicationsOpen && <div className="mt-4"><AdminLinkCopyButton path={`/membership/apply/${cohortNumberFromName(currentMeeting.cohort)}`} label={`${currentMeeting.cohort} 가입 신청서 링크 복사`} /></div>}
          {!!nextGroups?.data?.length && <div className="mt-4"><AdminLinkCopyButton path={`/membership/apply/${cohortNumberFromName(currentMeeting.nextCohort)}`} label={`${currentMeeting.nextCohort} 가입 신청서 링크 복사`} /></div>}
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-[var(--sage)] px-5 py-4">
          <CalendarClock className="text-[var(--forest)]" size={20} />
          <span className="text-sm font-semibold">다가오는 인터뷰 {upcomingBooked}건</span>
        </div>
      </div>
      <details open={date === selectedDate} className="group mt-10 rounded-[28px] border border-[var(--line)] bg-[var(--paper)]">
        <summary className="cursor-pointer list-none rounded-[28px] px-6 py-5 focus-visible:outline-[var(--forest)] [&::-webkit-details-marker]:hidden">
          <h2 className="flex items-center justify-between gap-3 text-xl font-semibold">
            인터뷰 가능 시간 관리
            <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-[var(--forest)] group-open:rotate-180" />
          </h2>
        </summary>
        <div className="px-6 pb-6">
          <p className="text-sm text-[var(--muted)]">시간대를 닫으면 신규 예약만 중단되고 이미 잡힌 인터뷰는 유지돼요.</p>
          <form action="/admin/interviews" className="mt-4 flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm font-semibold">날짜 선택
              <input className="rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-2" type="date" name="date" key={selectedDate} defaultValue={selectedDate} min={todayKey} required />
            </label>
            <button className="button button--ghost" type="submit">시간 조회</button>
          </form>
          <h3 className="mt-5 font-semibold">{formatSeoulDayHeading(new Date(dayStart).toISOString())} 시간대</h3>
          {!daySlots || daySlots.error ? <p>시간대를 불러오지 못했어요.</p>
            : daySlots.data.length ? <InterviewSlotControls key={selectedDate} slots={daySlots.data} />
            : <p className="mt-2 text-sm text-[var(--muted)]">이 날짜에 관리할 수 있는 남은 시간대가 없어요.</p>}
        </div>
      </details>
      <section className="mt-10 grid gap-6">
        {loadError ? (
          <div className="rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-7 text-sm leading-6 text-[var(--ink)]">{loadError}</div>
        ) : (
          <>
            {groups.length === 0 && (
              <div className="rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-8 text-center text-sm text-[var(--muted)]">다가오는 인터뷰 예약이 없습니다.</div>
            )}
            {groups.map((group) => (
              <article key={group.key} className="overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--paper)]">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-6 py-5">
                  <h2 className="text-xl font-semibold">{group.heading}</h2>
                  <span className="text-sm text-[var(--muted)]">{group.rows.filter((row) => row.status === "booked").length}건</span>
                </header>
                <InterviewTable rows={group.rows} />
              </article>
            ))}
            {past.length > 0 && (
              <details className="overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--paper)]">
                <summary className="cursor-pointer list-none px-6 py-5 text-sm font-semibold text-[var(--muted)]">지난 인터뷰 {past.length}건 보기</summary>
                <div className="border-t border-[var(--line)]"><InterviewTable rows={past} showDate /></div>
              </details>
            )}
          </>
        )}
      </section>
    </main>
  );
}
