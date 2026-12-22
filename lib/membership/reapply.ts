import { currentMeeting } from "@/data/currentMeeting";

export type Terms = {
  cohort: string; opens: string; closes: string; deadline: string;
  fee: number; bank: string; account: string; holder: string; refund: string;
};
export type Payment = {
  signed_at?: string; awaiting_payment?: boolean;
  id: string; application_token?: string | null; name: string; email: string | null; phone: string | null; source: string; cohort: string;
  payer: string; fee: number; requested_at: string; confirmed_at: string | null; note: string;
  application_id: number | null; status: "pending" | "approved" | "rejected" | null;
};
export type ReturningDetails = { name?: string | null; phone?: string | null; birthYear?: number | null };
export type Reapply = { state: "preparing"; cohort: string } | (Terms & { state: "open"; name: string; report_only?: boolean; signed_at?: string; phone?: string | null }) |
  { state: "waiting" | "scheduling" | "confirmed" | "pending" | "approved" | "rejected"; cohort: string; payer: string; fee: number; defaults?: ReturningDetails };

export function targetCohort(own: string | null) {
  return own && parseInt(own) < parseInt(currentMeeting.cohort) ? currentMeeting.cohort : currentMeeting.nextCohort;
}

export function invitationPath(cohort: string) {
  return `/invitation/${parseInt(cohort)}` as const;
}

export function applicationPath(cohort: string) {
  return `/membership/apply/${parseInt(cohort)}` as const;
}

export function reapplyLink(info?: Reapply | null) {
  if (info?.state === "open" && info.signed_at) return { label: info.cohort + " 입금 안내", href: invitationPath(info.cohort) };
  if (!info || (info.state === "open" && info.report_only)) return null;
  const labels = { preparing: "재참여 안내", scheduling: "일정 대기", open: "재참여 안내", waiting: "입금 확인 중", confirmed: "신청서 작성", pending: "신청 완료", approved: "참여 확정", rejected: "신청 결과" };
  return { label: info.cohort + " " + labels[info.state], href: info.state === "confirmed" ? applicationPath(info.cohort) : invitationPath(info.cohort) };
}
