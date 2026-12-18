"use client";

import { useActionState } from "react";
import { Trash2 } from "lucide-react";
import { registerGuideResource, removeGuideResource } from "./actions";

export function RemoveGuideResource({ id, title }: { id: string; title: string }) {
  const [error, action, pending] = useActionState(removeGuideResource, "");
  return (
    <form action={action} onSubmit={event => {
      if (!window.confirm(`‘${title}’ 링크를 목록에서 삭제할까요?\n원본 자료와 체크리스트는 그대로 유지됩니다.`)) event.preventDefault();
    }}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} aria-label={title + " 링크 삭제"} title="링크 삭제"
        className="inline-flex size-11 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--cream)] disabled:opacity-50">
        <Trash2 size={17} />
      </button>
      {error && <p role="alert" className="text-sm">{error}</p>}
    </form>
  );
}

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
