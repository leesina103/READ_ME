"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Heart } from "lucide-react";
import { saveFeedback } from "@/app/membership/community-actions";

type Comment = {
  id: number;
  display_name: string | null;
  cohort: string;
  created_at: string;
  content: string;
  mine: boolean;
};

type Props = {
  postId: number;
  counts: { hearts: number; comments: number; reacted: boolean };
  comments: Comment[];
  page: number;
};

const date = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "long" });

export function CommunityFeedback({ postId, counts, comments, page }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [edit, setEdit] = useState<{ id: number; text: string } | null>(null);
  const href = (n: number) => `/membership/community/${postId}?page=${n}#comments`;

  function submit(action: Parameters<typeof saveFeedback>[1], id?: number) {
    if (action === "delete" && !window.confirm("이 댓글을 삭제할까요?")) return;
    setError("");
    start(async () => {
      try {
        const message = await saveFeedback(postId, action, id, action === "add" ? draft : edit?.text);
        if (message) return setError(message);
        if (action === "add") {
          setDraft("");
          if (page > 1) router.replace(href(1));
        }
        if (action === "edit") setEdit(null);
        if (action === "delete" && comments.length === 1 && page > 1) router.replace(href(page - 1));
      } catch {
        setError("연결을 확인한 뒤 다시 시도해 주세요.");
      }
    });
  }

  function editor(id?: number) {
    const value = id ? edit?.text ?? "" : draft;
    return (
      <form onSubmit={(event) => { event.preventDefault(); submit(id ? "edit" : "add", id); }} className="mt-4">
        <textarea aria-label={id ? "댓글 수정" : "댓글 작성"} required maxLength={1000} rows={3} disabled={pending}
          placeholder="글을 읽으며 떠오른 생각을 나눠보세요." value={value}
          onChange={(event) => id ? setEdit({ id, text: event.target.value }) : setDraft(event.target.value)}
          className="block w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 text-sm leading-6 focus:outline-[var(--forest)]" />
        <div className="mt-2 flex flex-wrap items-center justify-end gap-3 text-sm">
          <span className="mr-auto text-xs tabular-nums text-[var(--muted)]">{value.length} / 1,000</span>
          {id && <button type="button" disabled={pending} onClick={() => setEdit(null)}>취소</button>}
          <button disabled={pending || !value.trim()} className="button button--primary disabled:opacity-50">{id ? "저장" : "댓글 등록"}</button>
        </div>
      </form>
    );
  }

  return (
    <section id="comments" aria-label="공감과 댓글" className="mt-8 scroll-mt-24 border-t border-[var(--line)] pt-6">
      <div className="flex flex-wrap items-center gap-5">
        <button className={`button ${counts.reacted ? "button--primary" : "button--ghost"}`} disabled={pending}
          aria-pressed={counts.reacted} onClick={() => submit(counts.reacted ? "undo" : "react")}>
          <Heart size={16} fill={counts.reacted ? "currentColor" : "none"} aria-hidden /> 공감 {counts.hearts}
        </button>
        <h2 className="font-semibold">댓글 {counts.comments}</h2>
      </div>
      {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
      {editor()}
      {comments.map(c => (
        <article key={c.id} className="mt-5 border-t border-[var(--line)] pt-5">
          <div className="flex flex-wrap items-center gap-x-2 text-sm text-[var(--muted)]">
            <strong className="text-[var(--ink)]">{c.display_name ?? "멤버"}</strong>
            <span>{c.cohort} · {date.format(new Date(c.created_at))}</span>
            {c.mine && !edit && <div className="ml-auto flex gap-4">
              <button className="min-h-11" disabled={pending} onClick={() => setEdit({ id: c.id, text: c.content })}>수정</button>
              <button className="min-h-11" disabled={pending} onClick={() => submit("delete", c.id)}>삭제</button>
            </div>}
          </div>
          {edit?.id === c.id ? editor(c.id) : <p className="mt-2 whitespace-pre-wrap leading-7 [overflow-wrap:anywhere]">{c.content}</p>}
        </article>
      ))}
      {(page > 1 || counts.comments > page * 20) && <nav aria-label="댓글 페이지" className="mt-6 flex justify-between text-sm">
        {page > 1 && <Link href={href(page - 1)}>이전 댓글</Link>}
        {counts.comments > page * 20 && <Link className="ml-auto" href={href(page + 1)}>다음 댓글</Link>}
      </nav>}
    </section>
  );
}
