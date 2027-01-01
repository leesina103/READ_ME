"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { ageLimit, ageNotice, interviewAgeError } from "@/lib/interview/age";
import { PrivacyNotice } from "@/components/PrivacyNotice";
import { submitWithoutReset } from "@/lib/submitWithoutReset";
import { CalendarCheck2, CheckCircle2, TriangleAlert } from "lucide-react";
import {
  submitInterviewApplicationAction,
  type InterviewApplicationState
} from "@/app/interview/apply/actions";

import { InterviewSchedulePicker } from "@/components/InterviewSchedulePicker";
import { formatInterviewTime } from "@/lib/interview/booking";
import type { InterviewSlot } from "@/lib/interview/slots";

const initialState: InterviewApplicationState = { status: "idle", message: "" };
type InterviewApplicationFormProps = {
  slots: InterviewSlot[];
  loadFailed?: boolean;
  preview?: boolean;
  member?: boolean;
};

export function InterviewApplicationForm({ slots, loadFailed = false, preview = false, member = false }: InterviewApplicationFormProps) {
  const disabled = preview || member;
  const [year, setYear] = useState("");
  const [checked, setChecked] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const birthInput = useRef<HTMLInputElement>(null);
  const error = interviewAgeError(year);
  const [state, formAction, pending] = useActionState(submitInterviewApplicationAction, initialState);
  useEffect(() => {
    if (!disabled && state.status === "success" && state.startsAt) window.dispatchEvent(new Event("readme:booked"));
  }, [disabled, state.status, state.startsAt]);

  if (state.status === "success" && state.startsAt) {
    return (
      <section className="interview-apply-success" aria-live="polite">
        <CheckCircle2 size={34} aria-hidden="true" />
        <p className="eyebrow">APPLICATION COMPLETE</p>
        <h2>인터뷰 예약을 받았습니다.</h2>
        <div className="interview-apply-success__time">
          <CalendarCheck2 size={20} aria-hidden="true" />
          <strong>{formatInterviewTime(state.startsAt)}</strong>
        </div>
        <p>{state.notificationStatus === "limited" ? "오늘 알림톡 발송 한도에 도달했어요. 예약은 완료됐으니 아래 관리 링크를 보관해 주세요." : "예약이 완료됐어요. 운영자가 문자로 일정과 안내 페이지를 보내드릴게요."}</p>
        <div className="cta-actions">
          {state.managementPath && <Link href={state.managementPath} className="button button--primary">예약 변경·취소</Link>}
          <Link href="/interview" className="button button--primary">인터뷰 안내 다시 보기</Link>
          <Link href="/" className="button button--ghost">READ ME 홈</Link>
        </div>
        <p>일정 변경·취소는 인터뷰 시작 전까지 가능해요. 예약 관리 링크를 보관해 주세요.</p>
      </section>
    );
  }

  if (loadFailed) {
    return (
      <section className="interview-apply-empty" role="alert">
        <TriangleAlert size={30} aria-hidden="true" />
        <h2>예약 일정을 불러오지 못했어요.</h2>
        <p>일시적인 오류로 보입니다. 잠시 뒤 다시 시도해 주세요.<br />같은 화면이 계속 보이면 운영진에게 알려주시면 바로 확인할게요.</p>
        <Link href="/interview" className="button button--primary">인터뷰 안내로 돌아가기</Link>
      </section>
    );
  }

  if (slots.length === 0) {
    return (
      <section className="interview-apply-empty">
        <CalendarCheck2 size={30} aria-hidden="true" />
        <h2>예약 가능한 일정을 준비하고 있어요.</h2>
        <p>새로운 인터뷰 일정이 열리면 이 페이지에서 날짜와 시간을 선택할 수 있습니다.</p>
        <Link href="/interview" className="button button--primary">인터뷰 안내로 돌아가기</Link>
      </section>
    );
  }

  return (
    <form action={disabled ? undefined : formAction} onSubmit={disabled ? event => event.preventDefault() : submitWithoutReset(formAction)} className="interview-apply-form">
      {!member && (
        <dialog ref={dialog} className="interview-age-dialog" aria-labelledby="age-title" aria-describedby="age-body"
          onClose={() => birthInput.current?.select()}>
          <h2 id="age-title">READ ME에 관심 가져주셔서 감사합니다.</h2>
          <p id="age-body">{ageNotice}<br />아쉽게도 이번에는 함께하기 어려운 점 너른 양해 부탁드립니다.</p>
          <button type="button" className="button button--primary" onClick={() => dialog.current?.close()}>확인</button>
        </dialog>
      )}
      <InterviewSchedulePicker slots={slots} disabled={pending} />

      <fieldset className="interview-apply-fieldset interview-contact-fields">
        <legend><span>03</span> 예약자 정보</legend>
        <p>예약 확인과 일정 안내에만 사용합니다.</p>
        <label>
          이름
          <input
            name="name"
            autoComplete="name"
            minLength={2}
            maxLength={30}
            required
            placeholder="이름을 입력해 주세요"
          />
        </label>
        {!member && (
          <label>출생연도
            <input ref={birthInput} name="birthYear" required inputMode="numeric" autoComplete="bday-year"
              pattern="[0-9]{4}" maxLength={4} placeholder="예) 1998" value={year}
              aria-describedby="age-error" aria-invalid={checked && !!error}
              onChange={event => { setYear(event.target.value); setChecked(false); }}
              onBlur={() => {
                if (!year || checked) return;
                setChecked(true);
                if (error === ageLimit) dialog.current?.showModal();
              }} />
            <span id="age-error" aria-live="polite">{checked && error}</span>
          </label>
        )}
        <label>
          전화번호
          <input
            type="tel"
            name="phone"
            autoComplete="tel"
            inputMode="tel"
            required
            placeholder="010-0000-0000"
          />
        </label>
      </fieldset>

      <PrivacyNotice kind="interview" />

      {state.message && state.status === "error" && (
        <p role="alert" className="interview-apply-status">{state.message}</p>
      )}

      {member && <p className="text-sm leading-6">기존 회원은 인터뷰 없이 참여할 수 있어 예약 버튼이 비활성화돼요.</p>}
      <button type="submit" className="button button--primary interview-apply-submit" disabled={disabled || pending || !!error || !slots.some((slot) => slot.available)}>
        {pending ? "예약 중..." : "이 일정으로 예약하기"}
      </button>
    </form>
  );
}
