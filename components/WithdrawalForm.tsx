"use client";

import { useState, useTransition } from "react";
import { inputClassName } from "./FormField";
import { changeWithdrawal } from "@/app/my/settings/withdrawal";

type Request = { id: string };

export function WithdrawalForm({ request, unavailable, preview }: {
  request: Request | null; unavailable?: boolean; preview?: boolean;
}) {
  const [sample, setSample] = useState<Request | null>(null);
  const current = preview ? sample : request;
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();

  function submit(form: FormData) {
    if (pending) return;
    if (preview) {
      setSample(current ? null : { id: "sample" });
      return;
    }
    start(async () => {
      setMessage(await changeWithdrawal(form).catch(() => "연결이 끊겼어요. 새로고침 후 신청 상태를 확인해 주세요."));
    });
  }

  return (
    <details open={!!current || preview} className="mt-8 break-keep text-sm leading-6 text-[var(--muted)]">
      <summary className="w-fit cursor-pointer py-3">{current ? "회원 탈퇴 신청 중" : "회원 탈퇴"}</summary>
      {unavailable ? <p>탈퇴 신청 상태를 불러오지 못했어요. <a className="underline" href="/privacy#rights">운영자에게 요청하기</a></p> :
        <form key={current?.id ?? "new"} action={submit} className="space-y-5 rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-6 text-[var(--ink)]">
          {current ? <>
            <input type="hidden" name="cancel" value={current.id} />
            <p>탈퇴 신청을 받았어요. 운영자가 처리하기 전까지 취소할 수 있어요.</p>
            <p>‘책과 글 나눔’ 게시글은 ‘탈퇴한 회원’으로 남아요.</p>
          </> : <>
            <p>탈퇴하면 계정과 자기소개, 독서 기록이 삭제돼요. 처리 후에는 복구할 수 없어요.</p>
            <p>‘책과 글 나눔’ 게시글은 ‘탈퇴한 회원’으로 남고 외부 링크는 삭제돼요.<br />삭제하고 싶은 글은 탈퇴 전에 직접 삭제해 주세요.</p>
            {!preview && <label className="block">현재 비밀번호<input className={inputClassName()} type="password" name="password" autoComplete="current-password" required /></label>}
          </>}
          {message && <p role="alert">{message}</p>}
          <button disabled={pending} className="button button--ghost">{current ? "탈퇴 신청 취소" : "탈퇴 신청하기"}</button>
        </form>}
    </details>
  );
}
