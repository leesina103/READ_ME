"use client";

import { useState, useTransition } from "react";
import { finishWithdrawal } from "@/app/admin/privacy/actions";
import { formatSeoulDateTime } from "@/lib/admin/format";
import { inputClassName } from "./FormField";

export type Withdrawal = {
  id: string; revision: string; requested_at: string; email: string; full_name: string | null;
  post_count: number; blocked: string | null;
  posts: { title: string; content: string; book?: string; author?: string }[];
  applications: { name: string; cohort: string; suffix: string }[] | null;
};

export function WithdrawalReview({ rows, preview }: { rows: Withdrawal[] | null; preview: boolean }) {
  const [done, setDone] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const visible = rows?.filter(r => !done.includes(r.id));
  return (
    <section className="my-8 space-y-4 rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-5 text-sm leading-6">
      <h2 className="text-lg font-semibold">회원 탈퇴 신청 {visible && visible.length + "건"}</h2>
      {!visible && <p role="alert">탈퇴 신청을 불러오지 못했습니다.</p>}
      {message && <p role="status">{message}</p>}
      {visible?.map(row => (
        <details key={row.revision} className="border-t border-[var(--line)] pt-4">
          <summary className="cursor-pointer font-semibold">{row.full_name} · {row.email} · {formatSeoulDateTime(row.requested_at)}</summary>
          <p className="mt-4">‘책과 글 나눔’ 게시글 {row.post_count}건 · 작성자는 ‘탈퇴한 회원’으로 표시됩니다.</p>
          {row.blocked ? <p role="alert">{row.blocked}</p> :
            <form className="mt-4 space-y-4" onSubmit={event => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              if (pending || !confirm(row.email + " 계정과 독서 기록을 영구 삭제할까요? 처리 후 복구할 수 없습니다.")) return;
              start(async () => {
                const error = preview ? "" : await finishWithdrawal(row.id, row.revision, form).catch(() => "새로고침 후 처리 상태를 확인해 주세요.");
                if (error) { setMessage(error); return; }
                setDone(ids => [...ids, row.id]);
                setMessage(preview ? "예시 탈퇴 처리를 완료했습니다." : "회원 탈퇴 처리를 완료했습니다.");
              });
            }}>
              {row.posts.map((post,i) => <article key={i} className="rounded-xl bg-[var(--cream)] p-4">
                <h3 className="font-semibold">{post.title}</h3>
                {post.book && <p>{post.book} · {post.author}</p>}
                <p className="mt-2 whitespace-pre-wrap">{post.content}</p>
              </article>)}
              {row.posts.length > 0 && <label className="block"><input required type="checkbox" name="checks" value="posts" /> 남길 글에 개인을 알아볼 수 있는 정보가 없습니다. 있다면 회원에게 수정을 요청해 주세요.</label>}
              <p>함께 삭제할 가입 신청서 · {row.applications?.map(a => [a.cohort,a.name,a.suffix].join(" ")).join(", ") || "없음"}</p>
              <label className="block"><input required type="checkbox" name="checks" value="identity" /> 위 신청서가 본인의 것임을 확인했고, 인터뷰 기록을 별도로 확인했습니다. 탈퇴 후 아래 파기 검토 목록에서 남은 예약 기록도 확인해 주세요.</label>
              <label className="block"><input required type="checkbox" name="checks" value="settled" /> 모임과 정산·환불 처리가 끝났고 필요한 보존 기록을 분리했습니다.</label>
              <label className="block"><input required type="checkbox" name="checks" value="external" /> 노션·구글 문서·캘린더·메일을 정리하고 회원에게 안내했습니다.</label>
              <label className="block">확인을 위해 ‘탈퇴 처리’를 입력해 주세요.
                <input className={inputClassName()} name="confirm" autoComplete="off" required pattern="탈퇴 처리" />
              </label>
              <button disabled={pending} className="button button--primary">탈퇴 최종 처리</button>
            </form>}
        </details>
      ))}
    </section>
  );
}
