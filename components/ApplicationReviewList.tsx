"use client";

import { useActionState, useState } from "react";
import { ConfirmationCopyButton } from "@/components/AdminLinkCopyButton";
import { Archive, Check, ChevronDown, Clock3, X } from "lucide-react";
import { currentMeeting } from "@/data/currentMeeting";
import {
  archiveMembershipApplicationAction,
  reviewMembershipApplicationAction,
  type ApplicationReviewState
} from "@/app/admin/applications/actions";
import { formatPhone, formatSeoulDateTime } from "@/lib/admin/format";
import { MembershipGroupDetails } from "@/components/MembershipGroupDetails";
import type { GroupMeeting } from "@/lib/membership/groupSelection";

export type MembershipApplication = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  cohort: string;
  active_cohort: string | null;
  returning_member: boolean;
  paid?: boolean;
  focused?: boolean;
  preview?: boolean;
  scheduled: boolean;
  birth_year: number | null;
  referral_sources: string[] | null;
  referral_other: string | null;
  message: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string;
  created_at: string;
  reviewed_at: string | null;
  archived_at?: string | null;
  group_id: string | null;
  host_name: string | null;
  venue: string | null;
  duration_minutes: number | null;
  meetings: GroupMeeting[] | null;
};

const initialState: ApplicationReviewState = { status: "idle", message: "" };

const statusLabel = {
  pending: "승인 대기",
  approved: "승인",
  rejected: "거절"
} as const;

const statusStyle = {
  pending: { className: "bg-[var(--sand)] text-[var(--ink)]", Icon: Clock3 },
  approved: { className: "bg-[var(--forest)] text-[var(--cream)]", Icon: Check },
  rejected: { className: "bg-[var(--line)] text-[var(--muted)]", Icon: X }
} as const;

const errorTextClassName = "text-[var(--error)]";
const weekday = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", weekday: "long" });

function ApplicationReviewCard({ application, onReviewed }: { application: MembershipApplication; onReviewed: (message: string) => void }) {
  const [state, formAction, pending] = useActionState(async (previous: ApplicationReviewState, form: FormData) => {
    const result = await reviewMembershipApplicationAction(previous, form);
    if (result.status === "success" && application.paid) onReviewed(result.message);
    return result;
  }, initialState);
  const [archiveState, archiveAction, archivePending] = useActionState(archiveMembershipApplicationAction, initialState);
  const reviewed = application.status !== "pending" || state.status === "success";
  const transition = application.active_cohort && (application.scheduled || !reviewed)
    ? `${application.active_cohort} 종료 후 ${application.cohort}로 자동 전환` : "";
  const StatusIcon = statusStyle[application.status].Icon;
  const days = [...new Set(application.meetings?.map(meeting => weekday.format(new Date(meeting.starts_at))))];
  const referral = application.referral_sources?.map(source =>
    source === "기타" && application.referral_other ? `기타 (${application.referral_other})` : source
  ).join(", ");
  const summary = [
    application.paid ? (application.returning_member ? "재참여 · 입금 확인 완료" : "신규 · 입금 확인 완료") : !reviewed && (application.returning_member ? "기존 회원 이메일 · 인터뷰 생략" : "신규 신청 · 인터뷰 확인 필요"),
    transition,
    application.birth_year && `${application.birth_year}년생`,
    application.email,
    application.phone && formatPhone(application.phone),
    days.join("·"),
    application.referral_sources?.length && `유입 경로: ${application.referral_sources.join(", ")}`
  ].filter(Boolean).join(" · ");

  return (
    <details open={application.focused} id={"application-" + application.id} className="group min-w-0 rounded-2xl border border-[var(--line)] bg-[var(--paper)]">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-4 py-3 font-semibold focus-visible:outline-[var(--forest)] sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 max-[820px]:flex-col">
          <span className="break-all">{application.name}</span>
          <span className="min-w-0 text-sm font-normal text-[var(--muted)] [overflow-wrap:anywhere]">{summary}</span>
        </span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-[var(--forest)] group-open:rotate-180" />
      </summary>
      <div className="border-t border-[var(--line)] p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${statusStyle[application.status].className}`}>
                <StatusIcon size={13} strokeWidth={2.5} aria-hidden="true" /> {statusLabel[application.status]}
              </span>
            </div>
            <p className="mt-2 text-sm text-[var(--muted)]">전화번호: {application.phone ? <a href={`tel:${application.phone}`} className="text-[var(--forest)] underline underline-offset-4">{formatPhone(application.phone)}</a> : "미수집"}</p>
          </div>
          <div className="flex items-center gap-3">
            <time className="text-xs text-[var(--muted)]" dateTime={application.created_at}>{formatSeoulDateTime(application.created_at)}</time>
            {application.status !== "pending" && !application.scheduled && (
              <form action={archiveAction} onSubmit={event => {
                if (!application.archived_at && !window.confirm(`${application.name}님의 ${application.cohort} 가입 신청서를 보관할까요?\n보관함에서 다시 확인할 수 있습니다.`)) event.preventDefault();
              }}>
                {application.archived_at && <input type="hidden" name="archivedAt" value={application.archived_at} />}
                <input type="hidden" name="applicationId" value={application.id} />
                <button
                  type="submit"
                  disabled={archivePending || application.preview}
                  aria-label={`${application.name} 신청 ${application.archived_at ? "복원" : "보관"}`}
                  className="inline-flex min-h-11 shrink-0 gap-1 px-3 text-sm items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition hover:border-[var(--forest)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Archive size={15} /> {application.archived_at ? "복원" : "보관"}
                </button>
              </form>
            )}
          </div>
        </div>
        {referral && <p className="mt-4 break-words text-sm leading-7 text-[var(--muted)]">유입 경로: {referral}</p>}
        {application.group_id && <div className="mt-5 rounded-2xl border border-[var(--line)] px-5 py-4">
          <p className="mb-3 text-xs font-semibold text-[var(--forest)]">{application.status === "approved" ? "확정한 모임" : "선택한 모임"}</p>
          <MembershipGroupDetails hostName={application.host_name ?? ""} venue={application.venue ?? ""} durationMinutes={application.duration_minutes ?? 180} meetings={application.meetings ?? []} />
        </div>}
        <div className="mt-5 rounded-2xl bg-[var(--cream)] px-5 py-4">
          <span className="text-xs font-semibold text-[var(--forest)]">신청자가 남긴 말</span>
          <p className="mt-2 whitespace-pre-line text-sm leading-7 text-[var(--muted)]">
            {application.message || "남긴 말이 없습니다."}
          </p>
        </div>
        {reviewed ? (
          <div className="mt-5 border-t border-[var(--line)] pt-5 text-sm leading-6 text-[var(--muted)]">
            <p>{application.admin_note || state.message || "관리자 메모가 없습니다."}</p>
            {application.scheduled ? <p className="mt-2">재참여 승인 완료 · {application.cohort} 자리를 확보했어요. 기존 계정을 그대로 사용합니다.</p>
              : null}
            {application.status === "approved" && <div className="mt-3">
              <ConfirmationCopyButton cohort={application.cohort} returning={application.returning_member} />
            </div>}
            {application.reviewed_at && <time className="mt-2 block text-xs" dateTime={application.reviewed_at}>처리: {formatSeoulDateTime(application.reviewed_at)}</time>}
            {application.archived_at && <p className="mt-1 text-xs">보관일 · {formatSeoulDateTime(application.archived_at)}</p>}
            {archiveState.status === "error" && <p role="status" className={`mt-3 ${errorTextClassName}`}>{archiveState.message}</p>}
          </div>
        ) : (
          <form action={formAction} className="mt-5 border-t border-[var(--line)] pt-5">
            <input type="hidden" name="applicationId" value={application.id} />
            <label className="block text-sm font-medium">
              관리자 메모 <span className="font-normal text-[var(--muted)]">(선택)</span>
              <textarea
                className="mt-2 min-h-24 w-full resize-y rounded-2xl border border-[var(--line)] bg-[var(--cream)] px-4 py-3 leading-7 outline-none focus:border-[var(--forest)]"
                name="adminNote"
                maxLength={1000}
                placeholder="승인 또는 거절 사유를 남겨두세요."
              />
            </label>
            {state.message && <p role="status" className={`mt-3 text-sm ${state.status === "error" ? errorTextClassName : "text-[var(--forest)]"}`}>{state.message}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="submit"
                name="decision"
                value="approved"
                onClick={event => {
                  const message = transition
                    ? `${application.name}님의 ${application.cohort} 자리를 지금 확보할까요?\n${transition}됩니다. 그전까지는 현재 기수에서만 답변을 작성할 수 있어요.`
                    : `${application.name}님의 ${application.cohort} 가입을 승인할까요?`;
                  if (!window.confirm(message)) event.preventDefault();
                }}
                disabled={pending}
                className="button button--primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Check size={16} /> {pending ? "처리 중..." : application.group_id ? "승인하고 모임 확정" : "승인하고 가입 허용"}
              </button>
              <button
                type="submit"
                name="decision"
                value="rejected"
                onClick={event => {
                  if (!window.confirm(`${application.name}님의 ${application.cohort} 가입 신청을 거절할까요?`)) event.preventDefault();
                }}
                disabled={pending}
                className="button button--ghost disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X size={16} /> 거절
              </button>
            </div>
          </form>
        )}
      </div>
    </details>
  );
}

type ReferralTotal = { cohort: string; source: string; total: number };

export function ApplicationReviewList({ applications, totals, archiveError = false, focus }: { focus?: number; archiveError?: boolean; applications: MembershipApplication[]; totals: ReferralTotal[] | null }) {
  const [notice, setNotice] = useState("");
  const [reviewedId, setReviewedId] = useState<number>();
  const selected = applications.find(a => a.id === (reviewedId ?? focus));
  const [active, setActive] = useState<"pending" | "completed" | "archived">(selected?.archived_at ? "archived" : selected && selected.status !== "pending" ? "completed" : "pending");
  const [search, setSearch] = useState("");
  const [cohort, setCohort] = useState<string>(selected?.cohort ?? currentMeeting.cohort);
  const cohorts = [...new Set([currentMeeting.cohort, ...applications.map(application => application.cohort), ...(totals ?? []).map(row => row.cohort)])]
    .sort((a, b) => b.localeCompare(a, "ko", { numeric: true }));
  const selectedCohort = cohorts.includes(cohort) ? cohort : currentMeeting.cohort;
  const cohortApplications = applications.filter(application => application.cohort === selectedCohort);
  const stats = totals?.filter(row => row.cohort === selectedCohort);
  const responses = stats?.find(row => !row.source)?.total ?? 0;
  const query = search.trim().toLowerCase();
  const matches = cohortApplications.map(a => a === selected ? { ...a, focused: true } : a).filter(item => item.name.toLowerCase().includes(query));
  const pending = matches.filter(item => item.status === "pending");
  const completed = matches.filter(item => item.status !== "pending" && !item.archived_at);
  const archived = matches.filter(item => item.archived_at);
  const tabs = [
    { id: "pending", label: "승인 대기", count: pending.length },
    { id: "completed", label: "완료", count: completed.length },
    { id: "archived", label: "보관함", count: archived.length }
  ] as const;
  const visible = { pending, completed, archived }[active];

  return (
    <div>
      <h2 className="mb-4 text-xl font-semibold">신청서 검토</h2>
      <div className="mb-4 flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-3 text-sm font-semibold">
        신청 기수
        <select value={selectedCohort} onChange={event => setCohort(event.target.value)}
          className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 text-[var(--ink)] focus-visible:outline-[var(--forest)]">
          {cohorts.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <input type="search" aria-label="이름 검색" placeholder="이름 검색" value={search}
        onChange={event => setSearch(event.target.value)}
        className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 text-sm sm:w-60" />
      </div>
      <details className="mb-6 rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-5 py-4">
        <summary className="cursor-pointer text-sm font-semibold text-[var(--forest)]">
          {selectedCohort} 유입 경로 통계{stats && ` · 응답 ${responses}건`}
        </summary>
        {!stats ? <p role="alert" className="mt-3">통계를 불러오지 못했어요.</p> : (
          <>
            <p className="mt-3 text-sm leading-6 text-[var(--muted)]">미응답은 제외하고 복수 선택은 경로마다 한 번씩 집계합니다. 접수를 닫으면 신청서에서 경로와 기타 설명을 지우고 기수별 통계만 남깁니다.</p>
            <ul className="mt-4 space-y-3">
              {stats.filter(row => row.source).map(row => (
                <li key={row.source}>
                  <div className="flex justify-between gap-3 text-sm"><span>{row.source}</span><strong>{row.total}건</strong></div>
                  <div className="mt-1 h-1.5 rounded-full bg-[var(--sand)]"><div className="h-full rounded-full bg-[var(--forest)]" style={{ width: (100 * row.total / responses) + "%" }} /></div>
                </li>
              ))}
            </ul>
          </>
        )}
      </details>
      {notice && <p role="status" className="mb-4 rounded-xl bg-[var(--sand)] p-4">{notice}</p>}
      <div role="group" aria-label="신청 처리 상태" className="mb-4 flex flex-wrap gap-2">
        {tabs.map(tab => (
          <button key={tab.id} type="button" aria-pressed={active === tab.id} onClick={() => setActive(tab.id)}
            className={`min-h-11 rounded-full border px-3 text-sm font-semibold ${active === tab.id ? "border-[var(--forest)] bg-[var(--forest)] text-[var(--cream)]" : "border-[var(--line)] bg-[var(--paper)] text-[var(--muted)]"}`}>
            {tab.label}{tab.id === "archived" && archiveError ? "" : ` ${tab.count}건`}
          </button>
        ))}
      </div>
      <div className="grid gap-2">
        {visible.map(application => <ApplicationReviewCard key={application.id} application={application} onReviewed={message => { setNotice(message); setReviewedId(application.id); setActive("completed"); }} />)}
        {visible.length === 0 && <p className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-6 text-center text-sm text-[var(--muted)]">
          {active === "archived" && archiveError ? "보관함을 불러오지 못했습니다. 데이터베이스 업데이트를 확인해 주세요."
            : query ? "이 탭에 일치하는 이름이 없습니다."
            : active === "archived" ? "보관된 신청이 없습니다."
            : active === "pending" ? "승인 대기 중인 신청이 없습니다." : "처리가 완료된 신청이 없습니다."}
        </p>}
      </div>
    </div>
  );
}
