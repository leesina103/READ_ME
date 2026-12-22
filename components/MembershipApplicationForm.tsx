"use client";

import { useActionState, useState } from "react";
import { ApplicationReceipt } from "./ApplicationReceipt";
import { PrivacyNotice } from "@/components/PrivacyNotice";
import { submitWithoutReset } from "@/lib/submitWithoutReset";
import { MembershipGroupDetails } from "@/components/MembershipGroupDetails";
import type { ReturningDetails } from "@/lib/membership/reapply";
import type { MembershipGroupOption } from "@/lib/membership/groupSelection";
import { referralSources } from "@/lib/membership/referral";
import {
  submitMembershipApplicationAction,
  type MembershipApplicationState
} from "@/app/membership/actions";

const initialState: MembershipApplicationState = { status: "idle", message: "" };

type MembershipApplicationFormProps = {
  cohort: string;
  email?: string;
  returning?: ReturningDetails;
  payment?: string;
  groups: MembershipGroupOption[];
  preview?: boolean;
  fee?: number;
  children?: React.ReactNode;
};

export function MembershipApplicationForm({ cohort, groups, email, returning, payment, fee, children, preview = false }: MembershipApplicationFormProps) {
  const [state, formAction, pending] = useActionState(submitMembershipApplicationAction, initialState);
  const [groupId, setGroupId] = useState("");
  const [selectedSources, setSelectedSources] = useState<string[]>([]);

  const selected = state.submitted && groups.find(group => group.id === state.submitted?.groupId);
  if (state.status === "success" && state.submitted && selected && typeof fee === "number") {
    return <div ref={node => { if (node) node.focus(); }} tabIndex={-1} className="outline-none">
      <ApplicationReceipt cohort={cohort} name={state.submitted.name} group={selected} fee={fee} returning={!!returning} />
    </div>;
  }
  const details = state.status === "success" ? undefined : returning;
  return (
    <>{children}<form
      key={state.status === "success" ? "submitted" : "application"}
      action={preview ? undefined : formAction}
      onSubmit={preview ? event => event.preventDefault() : submitWithoutReset(formAction)}
      className="mt-10 space-y-5"
    >
      {payment && <input type="hidden" name="payment" value={payment} />}
      <input type="hidden" name="cohort" value={cohort} />
      <fieldset disabled={pending || state.status === "success"} className="min-w-0 space-y-3">
        <legend className="text-lg font-semibold">참여할 일정 선택</legend>
        <p className="text-sm leading-7 text-[var(--muted)]">참여 가능한 일정을 하나 선택해 주세요. 운영자가 확인한 뒤 참여가 확정됩니다.</p>
        {groups.map((group) => <label key={group.id} className={`flex min-w-0 cursor-pointer items-start gap-3 rounded-2xl border p-5 max-[430px]:p-4 ${groupId === group.id ? "border-[var(--forest)] bg-[var(--cream)]" : "border-[var(--line)] bg-[var(--paper)]"}`}>
          <input type="radio" name="groupId" value={group.id} required checked={groupId === group.id} onChange={() => setGroupId(group.id)} className="mt-1 size-4 shrink-0 accent-[var(--forest)]"  />
          <MembershipGroupDetails hostName={group.host_name} hostStyle={group.host_style} venue={group.venue} durationMinutes={group.duration_minutes} meetings={group.meetings} application />
        </label>)}
      </fieldset>
      <label className="block text-sm font-medium">
        이름
        <input
          className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 outline-none focus:border-[var(--forest)] read-only:bg-[var(--sand)]"
          name="name"
          defaultValue={details?.name ?? ""}
          readOnly={!!details?.name}
          autoComplete="name"
          minLength={2}
          maxLength={30}
          required
          placeholder="이름을 입력해 주세요"
        />
      </label>
      <label className="block text-sm font-medium">
        이메일
        <input
          className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 outline-none focus:border-[var(--forest)] read-only:bg-[var(--sand)]"
          type="email"
          name="email"
          defaultValue={state.status === "success" ? "" : email}
          readOnly={!!email}
          autoComplete="email"
          maxLength={320}
          required
          placeholder="기존 계정 또는 가입에 사용할 이메일"
        />
      </label>
      <label className="block text-sm font-medium">
        전화번호
        <input
          className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 outline-none focus:border-[var(--forest)]"
          type="tel"
          name="phone"
          defaultValue={details?.phone ?? ""}
          autoComplete="tel"
          maxLength={20}
          required
          placeholder="010-1234-5678"
          aria-describedby="application-phone-help"
        />
        <span id="application-phone-help" className="mt-2 block text-sm font-normal text-[var(--muted)]">{returning ? "참여 안내를 받을 번호를 확인하고, 바뀌었다면 수정해 주세요." : "참여 안내를 문자로 보내드려요."}</span>
      </label>
      <label className="block text-sm font-medium">
        출생연도
        <input
          className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 outline-none focus:border-[var(--forest)] read-only:bg-[var(--sand)]"
          name="birthYear"
          defaultValue={details?.birthYear ?? ""}
          readOnly={!!details?.birthYear}
          inputMode="numeric"
          autoComplete="bday-year"
          pattern="[0-9]{4}"
          minLength={4}
          maxLength={4}
          required
          placeholder="1990"
        />
      </label>
      <label className="block text-sm font-medium">
        신청 기수
        <input
          className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--sand)] px-4 py-3 text-[var(--muted)]"
          value={`READ ME ${cohort}`}
          readOnly
        />
      </label>
      {!returning && <fieldset id="referral" disabled={pending || state.status === "success"} className="min-w-0 scroll-mt-28 space-y-3">
        <legend className="text-sm font-medium">READ ME를 어디서 알게 되셨나요?</legend>
        <div className="grid grid-cols-2 gap-3 max-[820px]:grid-cols-1 max-[430px]:gap-2">
          {referralSources.map((source, index) => (
            <label key={source} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 text-sm">
              <input type="checkbox" name="referralSources" value={source}
                required={index === 0 && selectedSources.length === 0}
                checked={state.status !== "success" && selectedSources.includes(source)}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setSelectedSources(previous => {
                    if (!checked) return previous.filter(item => item !== source);
                    if (source === "응답하지 않음") return [source];
                    return [...previous.filter(item => item !== "응답하지 않음"), source];
                  });
                }}
                className="size-4 shrink-0 accent-[var(--forest)]" />
              {source}
            </label>
          ))}
        </div>
        {state.status !== "success" && selectedSources.includes("기타") && (
          <label className="block text-sm font-medium">
            기타 경로
            <input name="referralOther" required maxLength={200} pattern=".*\S.*"
              placeholder="어디서 알게 되셨는지 적어 주세요"
              className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 outline-none focus:border-[var(--forest)]" />
          </label>
        )}
      </fieldset>}
      <label className="block text-sm font-medium">
        남기고 싶은 말 <span className="font-normal text-[var(--muted)]">(선택)</span>
        <textarea
          className="mt-2 min-h-32 w-full resize-y rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 leading-7 outline-none focus:border-[var(--forest)]"
          name="message"
          maxLength={1000}
          placeholder="운영자에게 전할 내용을 적어 주세요."
        />
      </label>
      <PrivacyNotice kind="application" />
      {state.message && (
        <p role="status" className="rounded-2xl border border-[var(--line)] px-4 py-3 text-sm leading-6 text-[var(--ink)]">
          {state.status === "success" && <strong className="block">가입 신청서 제출이 완료됐어요.</strong>}
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={preview || pending || !groupId || state.status === "success"}
        className="w-full rounded-2xl bg-[var(--ink)] px-4 py-3 font-medium text-[var(--cream)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "신청 중..." : state.status === "success" ? "신청 완료" : "가입 신청서 보내기"}
      </button>
    </form></>
  );
}
