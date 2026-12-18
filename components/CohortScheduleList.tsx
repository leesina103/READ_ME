"use client";

import { useActionState } from "react";
import { CalendarRange, Plus, Save } from "lucide-react";
import { saveCohortScheduleAction, type CohortScheduleState } from "@/app/admin/cohorts/actions";
import { FormField, FormMessage, inputClassName } from "@/components/FormField";
import { cohortPhase, type CohortSchedule } from "@/lib/admin/cohorts";
import { formatSeoulDate, seoulDateKey } from "@/lib/admin/format";
import { submitWithoutReset } from "@/lib/submitWithoutReset";

const initialState: CohortScheduleState = { status: "idle", message: "" };

function CohortScheduleCard({ cohort, now, count }: { cohort?: CohortSchedule; now: number; count?: number }) {
  const [state, formAction, pending] = useActionState(saveCohortScheduleAction.bind(null, cohort ?? null), initialState);
  const isNew = !cohort;
  const phase = cohort ? cohortPhase(cohort, now) : null;
  const submit = submitWithoutReset(data => {
    const today = seoulDateKey(new Date().toISOString());
    const start = String(data.get("startDate"));
    const end = String(data.get("endDate"));
    const open = data.has("applicationOpen");
    const warnings = [];
    if (cohort && seoulDateKey(cohort.starts_at) <= today && start !== seoulDateKey(cohort.starts_at)) {
      warnings.push(`이미 시작한 기수의 시작일을 ${start}로 바꿉니다. 회원의 닉네임 변경 가능 기간에 영향을 줄 수 있어요.`);
    }
    if (end && end >= start && end <= today && end !== (cohort?.ends_at && seoulDateKey(cohort.ends_at))) {
      warnings.push(`종료일은 ${end}입니다. ${end === today ? "오늘이 끝나면" : "저장 즉시"} 대화방이 읽기 전용으로 바뀝니다. 전환 예약이 있으면 다음 기수로 이동하며, 종료일을 되돌려도 이미 완료된 전환은 취소되지 않아요.`);
      if (open) warnings.push("기수가 종료되면 유입 경로와 기타 설명은 삭제되고 기수별 통계만 남습니다. 원문은 복원되지 않습니다.");
    }
    if (open !== (cohort?.application_open ?? false)) {
      warnings.push(open ? "이 기수의 가입 신청 접수를 엽니다." : "이 기수의 가입 신청 접수를 닫습니다. 신청서의 유입 경로와 기타 설명은 삭제되고 기수별 통계만 남습니다. 접수를 다시 열어도 원문은 복원되지 않습니다.");
    }
    if (warnings.length) {
      if (!confirm([`READ ME ${data.get("name")} 일정을 저장할까요?`, ...warnings].join("\n\n"))) return;
      data.set("confirmed", "yes");
    }
    formAction(data);
  });

  return (
    <form key={count} action={formAction} onSubmit={submit} className={`rounded-[28px] border bg-[var(--paper)] p-6 sm:p-7 ${isNew ? "border-dashed border-[var(--forest)]/40" : "border-[var(--line)]"}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        {cohort ? (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">READ ME {cohort.name}</h2>
              {phase && <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide ${phase.className}`}>{phase.label}</span>}
              {cohort.application_open && <span className="inline-flex rounded-full bg-[var(--forest)] px-2.5 py-1 text-[11px] font-bold tracking-wide text-[var(--cream)]">신청 접수 중</span>}
            </div>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {formatSeoulDate(cohort.starts_at)} 시작{cohort.ends_at ? ` · ${formatSeoulDate(cohort.ends_at)} 종료` : " · 종료일 미정"} · 참여 회원 {cohort.member_count}명
            </p>
            <input type="hidden" name="name" value={cohort.name} />
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-[var(--sage)]/60 text-[var(--forest)]"><Plus size={18} aria-hidden="true" /></span>
            <div>
              <h2 className="text-xl font-semibold">새 기수 추가</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">기수 이름과 시작일을 정하면 회원 명단과 대화방에서 바로 쓸 수 있어요.</p>
            </div>
          </div>
        )}
      </div>

      <div className={`mt-5 grid gap-4 ${isNew ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        {isNew && (
          <FormField label="기수 이름" hint="예: 2기">
            <input className={inputClassName()} name="name" required pattern="\d+\s*기" placeholder="2기" autoComplete="off" />
          </FormField>
        )}
        <FormField label="기수 시작일" hint="1주차 질문은 기수 시작일과 관계없이 그룹의 첫 모임 14일 전 0시에 열립니다. 시작일이 지나면 회원 닉네임이 잠깁니다.">
          <input className={inputClassName()} type="date" name="startDate" required defaultValue={cohort ? seoulDateKey(cohort.starts_at) : ""} />
        </FormField>
        <FormField label="종료일" hint="비워두면 진행 중으로 봅니다. 종료일 당일까지 답변을 남길 수 있어요.">
          <input className={inputClassName()} type="date" name="endDate" defaultValue={cohort?.ends_at ? seoulDateKey(cohort.ends_at) : ""} />
        </FormField>
      </div>

      <label className="mt-5 flex items-start gap-3 text-sm">
        <input type="checkbox" name="applicationOpen" defaultChecked={cohort?.application_open ?? false} className="mt-1 size-4 accent-[var(--forest)]" />
        <span>
          <span className="font-medium">가입 신청 접수 중</span>
          <span className="mt-1 block text-xs leading-5 text-[var(--muted)]">체크한 기수만 가입 신청서를 받습니다. 사이트에 공개된 신청서의 기수는 코드에서 정하므로 함께 맞춰야 합니다.</span>
        </span>
      </label>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {state.message ? <FormMessage tone={state.status === "success" ? "success" : "error"}>{state.message}</FormMessage> : <span />}
        <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-full bg-[var(--ink)] px-5 py-3 text-sm font-semibold text-[var(--cream)] disabled:cursor-not-allowed disabled:opacity-50">
          {isNew ? <Plus size={15} aria-hidden="true" /> : <Save size={15} aria-hidden="true" />} {pending ? "저장 중..." : isNew ? "기수 추가" : "일정 저장"}
        </button>
      </div>
    </form>
  );
}

export function CohortScheduleList({ cohorts, now }: { cohorts: CohortSchedule[]; now: number }) {
  return (
    <div className="grid gap-5">
      {cohorts.length === 0 && (
        <div className="flex items-center gap-4 rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-7 text-sm text-[var(--muted)]">
          <CalendarRange className="shrink-0 text-[var(--forest)]" /> 아직 등록된 기수가 없습니다. 아래에서 첫 기수를 추가해 주세요.
        </div>
      )}
      {cohorts.map((cohort) => <CohortScheduleCard key={cohort.name} cohort={cohort} now={now} />)}
      <CohortScheduleCard count={cohorts.length} now={now} />
    </div>
  );
}
