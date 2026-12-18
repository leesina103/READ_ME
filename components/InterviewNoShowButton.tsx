"use client";

import { useActionState } from "react";
import { setInterviewNoShow } from "@/app/admin/interviews/actions";

export function InterviewNoShowButton({ id, name, marked }: { id: string; name: string; marked: boolean }) {
  const [error, action, pending] = useActionState(setInterviewNoShow, "");
  const message = marked ? `${name}님의 무단 불참 표시를 해제할까요?`
    : `${name}님이 사전 연락 없이 불참했나요?\n인터뷰 날짜부터 3개월간 이 전화번호로 새 인터뷰 예약과 일정 변경, 가입 신청이 제한됩니다. 이미 잡힌 예약은 유지됩니다.`;
  return <form action={action} onSubmit={event => { if (!confirm(message)) event.preventDefault(); }}>
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="mode" value={marked ? "clear" : "mark"} />
    <button type="submit" className="min-h-11 whitespace-nowrap text-xs underline" disabled={pending}>
      {pending ? "처리 중..." : marked ? "불참 표시 해제" : "무단 불참 표시"}
    </button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
