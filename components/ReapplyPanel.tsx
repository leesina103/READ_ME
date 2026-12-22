"use client";

import Link from "next/link";
import { PrivacyNotice } from "@/components/PrivacyNotice";
import { CohortLabel } from "@/components/CohortLabel";
import styles from "@/app/invitation/page.module.css";
import { useActionState, useState } from "react";
import { CopyAccountButton } from "@/components/CopyAccountButton";
import { MembershipGroupDetails } from "@/components/MembershipGroupDetails";
import { formatPhone, formatSeoulDateTime } from "@/lib/admin/format";
import { signupReapply, reportPayment } from "@/app/membership/reapply-actions";
import type { MembershipGroupOption } from "@/lib/membership/groupSelection";
import { reapplyLink, type Reapply } from "@/lib/membership/reapply";

const messages = {
  waiting: "입금 확인을 요청했어요. 운영자가 입금을 확인한 뒤 문자로 신청서 링크를 보내드려요.",
  scheduling: "입금을 확인했어요. 아직 선택할 수 있는 모임이 없어요. 일정이 열리면 이곳에서 신청서를 작성할 수 있어요.",
  confirmed: "입금을 확인했어요. 가입 신청서에서 참여할 모임을 선택해 주세요.",
  pending: "신청서를 받았어요. 운영자가 승인하면 문자로 알려드려요.",
  approved: "참여가 확정됐어요. 기존 계정을 그대로 사용해 주세요.",
  rejected: "신청이 승인되지 않았어요. 입금 처리와 관련해 운영자에게 문의해 주세요."
};

export function InvitationFee({ cohort, fee, open = false }: { cohort: string; fee: number; open?: boolean }) {
  const discounted = cohort === "2기" && fee < 160000;
  const amount = (value: number) => value % 10000 === 0 ? value / 10000 + "만 원" : value.toLocaleString("ko-KR") + "원";
  return <>
    <div>
      <span className="eyebrow"><CohortLabel>{cohort}</CohortLabel> 참가비</span>
      {discounted && <p className={styles.discount}>2기 특별가 <del>160,000원</del></p>}
      <h3>{fee.toLocaleString("ko-KR")}원</h3>
      {discounted && <p>READ ME 2기 참가비는 정가 16만 원에서 {amount(160000 - fee)} 할인한 {amount(fee)}이에요.</p>}
    </div>
    {!open && <p>아직 입금을 받지 않아요. 입금 접수가 시작되면 이곳에서 계좌를 확인하실 수 있어요.</p>}
  </>;
}

export function InvitationGroups({ groups }: { groups: MembershipGroupOption[] }) {
  return <div className="mt-6 space-y-4">
    <h3 className="text-xl font-semibold">참여 가능한 모임</h3>
    {groups.map(g => <div key={g.id} className="rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-5">
          <p className="mb-3 whitespace-pre-line text-sm">장소 · {g.venue || "모임 2일 전부터 나의 서재에서 확인하실 수 있어요."}</p>
          <MembershipGroupDetails hostName={g.host_name} hostStyle={g.host_style} venue={g.venue} durationMinutes={g.duration_minutes} meetings={g.meetings} application />
        </div>)}
  </div>;
}

export function ReapplyPanel({ info, groups, preview = false, guest = false }: {
  info: Reapply | null; groups: MembershipGroupOption[]; preview?: boolean; guest?: boolean;
}) {
  const [signupError,signup,signing] = useActionState(signupReapply,"");
  const [sampleTime,setSampleTime] = useState("");
  const signed = info?.state === "open" && (info.signed_at || sampleTime);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [sameName, setSameName] = useState(guest);
  const [payer, setPayer] = useState<string | null>(null);
  const [request, setRequest] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [message, action, pending] = useActionState(reportPayment, "");
  const link = reapplyLink(info);
  if (submitted || (guest && message === "입금 확인 요청을 접수했어요.")) return <p role="status">{messages.waiting}</p>;
  return <div className="space-y-6 leading-7 [overflow-wrap:anywhere]">
    {info && info.state !== "open" && info.state !== "preparing" && <h2 className="text-xl font-semibold">{link?.label}</h2>}
    {!info ? <p>지금은 입금 확인 요청을 받지 않아요.</p> :
      info.state === "preparing" ? <p>회비와 입금 계좌를 준비하고 있어요. 등록되면 이곳에서 확인하실 수 있어요.</p> :
      info.state !== "open" ? <section className="space-y-4 rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-6">
        <p>{messages[info.state]}</p>
        <p className="text-sm text-[var(--muted)]">입금자 {info.payer} · 회비 {info.fee.toLocaleString("ko-KR")}원</p>
        {info.state === "confirmed" && link && <Link className="button button--primary" href={link.href + (preview ? "?preview=1&returning=1" : "")}>가입 신청서 작성하기</Link>}
      </section> : <>
      <InvitationFee cohort={info.cohort} fee={info.fee} open />
      {groups.length > 0 && <InvitationGroups groups={groups} />}
      {!guest && !signed ? info.report_only ? <p>재참여 신청이 마감됐어요.</p> :
        <form action={preview ? undefined : signup} onSubmit={preview ? e => {e.preventDefault(); setSampleTime(new Date().toISOString());} : undefined} className="space-y-4">
          <input type="hidden" name="cohort" value={info.cohort} />
          <p>신청 후 2~3일 이내에 입금해 주세요. 정확한 기한은 문자로 안내해 드려요.</p>
          <label className="block font-semibold">안내 문자 받을 휴대폰 번호
            <input name="phone" type="tel" autoComplete="tel" required pattern="01[016789]-[0-9]{3,4}-[0-9]{4}"
              placeholder="010-1234-1234" maxLength={13} defaultValue={formatPhone(info.phone ?? "")}
              onChange={({currentTarget: input}) => {
                const raw = input.value;
                const digits = raw.replace(/\D/g, "");
                const before = raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, "").length;
                input.value = digits.length >= 10 ? formatPhone(digits)
                  : digits.replace(/^(\d{3})(\d{1,4})(\d*)$/, (_, a, b, c) => [a,b,c].filter(Boolean).join("-"));
                let caret = 0;
                for (let n = 0; n < before && caret < input.value.length; caret++) {
                  if (input.value[caret] !== "-") n++;
                }
                input.setSelectionRange(caret, caret);
              }}
              className="mt-2 block w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3" />
          </label>
          <button className="button button--primary" disabled={signing}>{signing ? "신청 중" : "재참여 신청하기"}</button>
          <p role="status">{signupError}</p>
        </form> : <>
      <section className="space-y-4">
        {signed && <p role="status"><strong>재참여 신청을 받았어요.</strong><br />신청 일시 {formatSeoulDateTime(signed)}</p>}
        {info.report_only && <p>모집은 마감됐어요. {guest ? "초대장을 받으신 분은" : "이미 재참여를 신청하신 분은"} 문자로 안내받은 기한까지 입금한 뒤 확인을 요청해 주세요.</p>}
        {preview && <p className={styles.paymentNote} role="status">미리보기입니다. 실제 계좌이므로 입금하지 마세요. 날짜는 예시이며 확인 요청은 전송되지 않습니다.</p>}
        <div className={styles.bankCard}>
          <span className="eyebrow">입금 계좌</span>
          <p className={styles.accountNumber}>{info.account}</p>
          <p>{info.bank} · 예금주 {info.holder}</p>
          <CopyAccountButton account={info.account} />
        </div>
        {!info.report_only && <p>{!guest && "재참여 신청 후 2~3일 이내에 입금해 주세요. 정확한 입금 기한은 문자로 안내해 드려요."}{guest && "문자로 안내받은 기한까지 입금해 주세요."}</p>}
        {!info.report_only && <p>입금 후 아래 버튼을 눌러 입금자명을 알려 주세요.</p>}
      </section>
      {!editing ? <button className="button button--primary" onClick={() => { if (guest && !request) setRequest(crypto.randomUUID()); setEditing(true); }}>입금했어요</button> :
        <form className="space-y-4" action={preview ? undefined : action} onSubmit={preview ? event => {
          event.preventDefault();
          setSubmitted(true);
        } : undefined}>
          <input type="hidden" name="cohort" value={info.cohort} />
          <input type="hidden" name="fee" value={info.fee} />
          <input type="hidden" name="account" value={info.account} />
          {guest && <>
            <label className="block font-semibold">인터뷰 때 사용한 이름<input required name="name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" minLength={2} maxLength={30} className="mt-2 block w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3" /></label>
            <input type="hidden" name="request" value={request} />
          </>}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <label htmlFor="payment-payer" className="font-semibold">입금자명</label>
              {guest && <label className="flex cursor-pointer items-center gap-2 py-2 text-sm">
                <input type="checkbox" checked={sameName} onChange={e => setSameName(e.target.checked)} className="size-4 accent-[var(--forest)]" />
                이름과 동일
              </label>}
            </div>
            <input id="payment-payer" autoFocus={!guest} required name="payer" maxLength={50}
              readOnly={sameName} value={sameName ? name : payer ?? info.name} onChange={e => setPayer(e.target.value)}
              className="mt-2 block w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3 read-only:bg-[var(--sand)]" />
          </div>
          <p>통장에 표시되는 이름을 입력해 주세요. 입금 확인 후 문자로 신청서 링크를 보내드려요.</p>
          {guest && <PrivacyNotice kind="payment" />}
          <div className="flex flex-wrap gap-3"><button disabled={pending} type="button" className="button button--ghost" onClick={() => setEditing(false)}>취소</button>
          <button disabled={pending} className="button button--primary">{pending ? "접수 중…" : "입금 확인 요청하기"}</button></div>
          <p role="status">{message}</p>
        </form>}
      </>}
      {guest && <Link className="block underline" href={"/login?next=" + encodeURIComponent("/invitation/" + parseInt(info.cohort))}>기존 회원은 로그인 후 재참여 안내 보기</Link>}
    </>}
  </div>;
}
