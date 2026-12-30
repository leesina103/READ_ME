"use client";

import { useActionState, useRef, useState } from "react";
import { Pencil, SendHorizonal, X } from "lucide-react";
import { saveSessionAnswerAction, type FormActionState } from "@/app/auth/actions";

const initialState: FormActionState = { status: "idle", message: "" };
const answerButtonClass = "group inline-flex min-h-11 cursor-pointer items-center rounded-full text-[var(--forest)] focus-visible:outline-2 focus-visible:outline-[var(--forest)] disabled:cursor-default disabled:opacity-50";
const answerPillClass = "inline-flex items-center gap-1.5 rounded-full border border-[var(--sage)] bg-[var(--cream)] px-3 py-1 text-sm font-semibold group-hover:bg-[var(--paper)]";

type TalkComposerProps = {
  cohortNumber: number;
  week: number;
  question: number;
  initialContent: string;
  hasAnswer: boolean;
  staffView: boolean;
  children?: React.ReactNode;
  onExampleSubmit?: (content: string) => void;
};

export function TalkComposer({ children, ...props }: TalkComposerProps) {
  const [editing, setEditing] = useState(false);
  if (props.hasAnswer && !editing) return <div className="text-right">
    {children}
    <button type="button" className={answerButtonClass} onClick={() => setEditing(true)}>
      <span className={answerPillClass}>
        <Pencil size={14} aria-hidden="true" /> 수정
      </span>
    </button>
  </div>;

  return <AnswerForm {...props} close={() => setEditing(false)} />;
}

function AnswerForm({ cohortNumber, week, question, initialContent, hasAnswer, staffView, onExampleSubmit, close }: TalkComposerProps & { close: () => void }) {
  const [draft, setDraft] = useState(initialContent);
  const dialog = useRef<HTMLDialogElement>(null);
  const deleting = hasAnswer && !draft.trim();
  async function submitExample(_previous: FormActionState, form: FormData): Promise<FormActionState> {
    const content = String(form.get("content") ?? "").trim();
    if (!deleting && (content.length < 2 || content.length > 2000)) {
      return { status: "error", message: "답변은 2자 이상 2000자 이하로 작성해 주세요." };
    }
    onExampleSubmit?.(content);
    return { status: "success", message: deleting ? "예시 답변을 삭제했어요." : "예시 답변을 표시했어요." };
  }
  const [state, formAction, pending] = useActionState(async (previous: FormActionState, form: FormData) => {
    const result = await (onExampleSubmit ? submitExample : saveSessionAnswerAction)(previous, form);
    if (result.status === "success") close();
    return result;
  }, initialState);
  const inputId = `talk-answer-${question}`;
  const messageId = `${inputId}-message`;

  return (
    <form action={formAction} onSubmit={event => {
      if (!deleting) return;
      if (!dialog.current?.open) {
        event.preventDefault();
        dialog.current?.showModal();
        return;
      }
      dialog.current.close();
    }}>
      <input type="hidden" name="cohort" value={cohortNumber} />
      <input type="hidden" name="intent" value={deleting ? "delete" : "save"} />
      <input type="hidden" name="week" value={week} />
      <div className="flex items-end gap-3 max-[430px]:flex-col max-[430px]:items-stretch">
        <input type="hidden" name="question" value={question} />
        <label className="sr-only" htmlFor={inputId}>{question}번 질문에 대한 나의 답변</label>
        <textarea
          id={inputId}
          rows={hasAnswer ? 5 : 2}
          autoFocus={hasAnswer}
          className={`w-full flex-1 rounded-2xl border border-[var(--line)] bg-white/60 px-4 py-3 text-[15px] leading-7 outline-none focus:border-[var(--forest)] ${hasAnswer ? "field-sizing-content min-h-[calc(5lh+1.5rem+2px)] max-h-[calc(8lh+1.5rem+2px)] resize-none overflow-y-auto" : "min-h-20 resize-y"}`}
          name="content"
          readOnly={pending && deleting}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          placeholder={hasAnswer ? "답변을 수정할 수 있어요." : "리미의 질문에 답해 보세요."}
          minLength={deleting ? undefined : 2}
          maxLength={2000}
          required={!hasAnswer}
          aria-describedby={state.message ? messageId : undefined}
        />
        <button
          type="submit"
          disabled={pending || (!deleting && draft.trim().length < 2)}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--forest)] px-5 py-3 text-sm font-semibold text-[var(--cream)] cursor-pointer disabled:cursor-default disabled:opacity-50 max-[430px]:w-full"
        >
          {pending ? (deleting ? "삭제 중..." : "저장 중...") : deleting ? "답변 삭제하기" : hasAnswer ? "저장" : "보내기"} <SendHorizonal size={14} />
        </button>
      </div>
      {hasAnswer && <button type="button" disabled={pending} onClick={close} className={answerButtonClass}>
        <span className={answerPillClass}><X size={14} aria-hidden="true" /> 취소</span>
      </button>}
      {deleting && (
        <dialog ref={dialog} aria-labelledby={inputId + "-title"} aria-describedby={inputId + "-description"}
          className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-6 text-left text-[var(--ink)] backdrop:bg-[var(--ink)]/40">
          <h2 id={inputId + "-title"} className="text-xl font-semibold">{onExampleSubmit ? "예시 답변을 삭제할까요?" : "답변을 삭제할까요?"}</h2>
          <p id={inputId + "-description"} className="mt-3 break-keep text-sm leading-7">
            {onExampleSubmit ? "작성한 예시 답변만 지워져요." : staffView ? "삭제한 답변은 복구할 수 없어요." : "삭제한 답변은 복구할 수 없고, 이 질문의 동료 답변도 다시 잠겨요."}
          </p>
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" className="button" onClick={() => dialog.current?.close()}>취소</button>
            <button type="submit" className="button button--primary" disabled={pending}>삭제</button>
          </div>
        </dialog>
      )}
      {state.message && <p id={messageId} role={state.status === "error" ? "alert" : "status"} className={`mt-3 rounded-2xl px-4 py-3 text-sm leading-6 ${state.status === "error" ? "bg-[var(--sand)]" : "bg-[var(--sage)]/40"}`}>{state.message}</p>}
    </form>
  );
}
