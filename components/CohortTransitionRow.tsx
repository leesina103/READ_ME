"use client";

import { useActionState } from "react";
import { cancelCohortTransition } from "@/app/admin/cohorts/actions";
import { formatSeoulDate } from "@/lib/admin/format";

export type CohortTransition = {
  id: string;
  display_name: string;
  source_cohort: string;
  target_cohort: string;
  ends_at: string | null;
  group_name: string | null;
  as_guide: boolean;
  failed: boolean;
};

export function CohortTransitionRow({ row }: { row: CohortTransition }) {
  const [error, action, pending] = useActionState(cancelCohortTransition, "");
  const status = row.failed ? "전환 실패 · 한 시간 후 재시도" : row.ends_at ? `${formatSeoulDate(row.ends_at)} 종료 후 전환` : "현재 기수 종료일 설정 필요";
  return <form action={action} className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm" onSubmit={event => {
    if (!confirm(`${row.display_name}님의 ${row.target_cohort} 전환 예약을 취소할까요?\n다음 기수 자리와 가이드 예약을 해제하고 신청서는 승인 대기로 돌립니다. 현재 기수 활동은 유지됩니다.`)) event.preventDefault();
  }}>
    <input type="hidden" name="id" value={row.id} />
    <p>{row.display_name}{row.as_guide && " (가이드)"} · {row.source_cohort} → {row.target_cohort} {row.group_name} · {status}</p>
    <button className="button" disabled={pending}>{pending ? "취소 중…" : "전환 예약 취소"}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
