"use client";

import { useActionState } from "react";
import { setInterviewSlotOpen } from "@/app/admin/interviews/actions";
import { formatSeoulTime } from "@/lib/admin/format";

export function InterviewSlotControls({ slots }: {
  slots: { id: number; starts_at: string; is_open: boolean }[];
}) {
  const [message, action, pending] = useActionState(setInterviewSlotOpen, "");
  return <>
    <ul className="mt-5 grid gap-2 min-[430px]:grid-cols-2 min-[820px]:grid-cols-3">
      {slots.map(slot => {
        const time = formatSeoulTime(slot.starts_at);
        return <li key={slot.id}>
          <form action={action} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-3 py-1">
            <input type="hidden" name="slotId" value={slot.id} />
            <span className="text-sm">{time} · {slot.is_open ? "열림" : "닫힘"}</span>
            <button type="submit" name="mode" value={slot.is_open ? "close" : "open"} disabled={pending}
              aria-label={`${time} 예약 ${slot.is_open ? "닫기" : "열기"}`}
              className="min-h-11 px-2 text-sm font-semibold text-[var(--forest)] underline underline-offset-4 disabled:opacity-50">
              {slot.is_open ? "닫기" : "열기"}
            </button>
          </form>
        </li>;
      })}
    </ul>
    <p role="status" className="mt-2 text-sm text-[var(--muted)]">{message}</p>
  </>;
}
