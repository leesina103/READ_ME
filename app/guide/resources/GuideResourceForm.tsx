"use client";

import { useActionState } from "react";
import { registerGuideResource } from "./actions";

export function GuideResourceForm({ cohorts }: { cohorts: string[] }) {
  const [state, action, pending] = useActionState(registerGuideResource, { message: "" });

  return (
    <form action={action}>
      <label>
        제목
        <input name="title" maxLength={120} required />
      </label>
      <label>
        자료 링크
        <input name="url" type="url" placeholder="https://" maxLength={2048} required />
      </label>
      <label>
        공개 범위
        <select name="scope" defaultValue="common" className="min-h-11 min-w-0 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3" required>
          <option value="common">공통 자료</option>
          {cohorts.map(cohort => (
            <optgroup key={cohort} label={cohort}>
              {[1, 2, 3, 4].map(round => <option key={round} value={`${round}:${cohort}`}>{cohort} · {round}회차</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <button className="button" disabled={pending}>{pending ? "등록 중…" : "링크 등록"}</button>
      {state.message && <p role="status">{state.message}</p>}
    </form>
  );
}
