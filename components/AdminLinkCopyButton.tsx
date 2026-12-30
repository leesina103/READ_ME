"use client";

import { siteUrl } from "@/lib/siteUrl";
import { useState } from "react";

export function AdminLinkCopyButton({ path, label, messageBody }: { path: string; label: string; messageBody?: string }) {
  const [message, setMessage] = useState("");
  const [manualText, setManualText] = useState("");
  const [pending, setPending] = useState(false);

  async function copy() {
    setPending(true);
    const url = new URL(path, siteUrl).href;
    const text = messageBody ? messageBody + "\n\n" + url : url;
    try {
      await navigator.clipboard.writeText(text);
      setManualText("");
      setMessage("복사했어요. 안내할 분에게 문자로 보내 주세요.");
    } catch {
      setManualText(text);
      setMessage("아래 내용을 선택해 직접 복사해 주세요.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-w-0 max-w-full">
      <button type="button" onClick={copy} disabled={pending} className="button button--ghost disabled:opacity-50">{label}</button>
      {message && <p role="status" className="mt-2 text-sm leading-6 text-[var(--muted)]">{message}</p>}
      {manualText && <textarea rows={messageBody ? 6 : 2} aria-label={messageBody ? (label === "입금 안내 문자 복사" ? "입금 안내 문자" : "참여 확정 안내 문자") : `${label} 주소`} readOnly value={manualText} onFocus={(event) => event.currentTarget.select()} className="mt-2 w-full min-w-0 rounded-lg border border-[var(--line)] bg-[var(--paper)] p-2 text-sm" />}
    </div>
  );
}

export function ConfirmationCopyButton({ cohort, returning }: { cohort: string; returning: boolean }) {
  const guide = returning
    ? "별도의 회원가입 없이 기존 계정으로 참여하실 수 있습니다."
    : "아래 링크에서 가입 신청서에 작성한 이메일로 회원가입을 진행해 주세요.";
  return <AdminLinkCopyButton label="안내 문자 복사" path={returning ? "/membership" : "/signup"}
    messageBody={`안녕하세요, READ ME입니다.\n${cohort} 참여가 확정되었습니다. 🌿\n${guide}`} />;
}
