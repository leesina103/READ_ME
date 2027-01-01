"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

const notices = {
  interview: {
    title: "인터뷰 예약",
    items: "출생연도, 이름, 전화번호, 예약 일시와 예약·참석 상태",
    purpose: "신규 예약 대상 확인, 인터뷰 일정 관리, 문자 안내, 결과 안내와 무단 불참 시 신청 제한",
    period: "출생연도는 예약 대상 확인에만 사용하고 저장하지 않습니다. 나머지 정보는 취소 처리 또는 결과 안내와 관련 문의 처리가 끝날 때까지 보관합니다. 무단 불참 시 전화번호와 불참일은 불참일로부터 3개월간 재예약과 가입 신청을 제한하는 데 사용합니다."
  },
  payment: {
    title: "입금 확인 요청",
    items: "이름, 입금자명, 신청 기수, 회비, 입금 확인 요청 및 처리 일시",
    purpose: "입금 내역 대조, 가입 신청서 안내, 회비 정산과 환불 처리",
    period: "해당 기수의 회비 정산과 환불 처리가 끝날 때까지 보관합니다."
  },
  application: {
    title: "가입 신청",
    items: "이름, 이메일, 전화번호, 출생연도, 신청 기수와 선택한 모임",
    purpose: "신청 검토, 입금 확인, 모임 배정, 참여 안내와 무단 불참에 따른 신청 제한 확인",
    period: "신청 결과 안내와 관련 문의 처리가 끝날 때까지 보관합니다. 승인 후에는 모임 운영에 필요한 연락처와 배정 정보를 해당 기수 종료까지, 계정과 참여 이력은 탈퇴 시까지 보관합니다."
  }
};

type NoticeKind = keyof typeof notices;

export function PrivacyDetails({ kind }: { kind: NoticeKind }) {
  const notice = notices[kind];
  return (
    <dl className="grid gap-3">
      {[["수집 항목", notice.items], ["이용 목적", notice.purpose], ["보유 기간", notice.period]].map(([label, value]) => (
        <div key={label} className="grid grid-cols-[5em_1fr] gap-x-2 max-[430px]:grid-cols-1">
          <dt className="font-semibold text-[var(--forest)]">{label}</dt>
          <dd className={label === "보유 기간" ? "font-semibold" : undefined}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PrivacyNotice({ kind }: { kind: NoticeKind }) {
  const [open, setOpen] = useState(false);
  return (
    <fieldset id="privacy-notice" className="min-w-0 scroll-mt-28 text-sm leading-6 break-keep">
      <legend className="sr-only">{notices[kind].title} 개인정보 수집·이용</legend>
      <div className="flex flex-wrap items-center gap-x-4 pl-6">
        <label className="-ml-6 flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
          <input className="m-0 size-4 shrink-0 accent-[var(--forest)]" type="checkbox" name={kind === "payment" ? "consent" : "privacyConsent"} required />
          <span>{kind === "payment" ? "[필수] 개인정보 수집·이용 동의" : "[필수] 개인정보 수집·이용에 동의합니다."}</span>
        </label>
        <button type="button" aria-expanded={open} aria-controls="privacy-details"
          className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm leading-6 text-[var(--forest)]"
          onClick={() => setOpen(!open)}>
          <span className="underline underline-offset-4">{open ? "접기" : "자세히 보기"}</span>
          <ChevronDown aria-hidden="true" size={14} className={open ? "rotate-180" : undefined} />
        </button>
      </div>
      <div id="privacy-details" hidden={!open} className="mt-2 space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4">
        <PrivacyDetails kind={kind} />
        <p className="text-[var(--muted)]">
          동의를 거부할 수 있습니다. 동의하지 않으면 {notices[kind].title}을 진행할 수 없습니다.<br />
          <a className="font-medium underline underline-offset-4" href={"/privacy#" + kind} target="_blank" rel="noopener noreferrer">개인정보처리방침 보기<span className="sr-only"> (새 창)</span></a>
        </p>
      </div>
    </fieldset>
  );
}
