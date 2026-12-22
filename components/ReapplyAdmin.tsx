"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { formatSeoulDate, formatSeoulDateTime, formatPhone } from "@/lib/admin/format";
import { managePayment, saveTerms } from "@/app/membership/reapply-actions";
import { AdminLinkCopyButton, ConfirmationCopyButton } from "@/components/AdminLinkCopyButton";
import { applicationPath, invitationPath, type Payment, type Terms } from "@/lib/membership/reapply";
import { submitWithoutReset } from "@/lib/submitWithoutReset";

const input = "block w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--cream)] p-3 mt-2";
const card = "space-y-4 rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-5 [overflow-wrap:anywhere]";
const fields = [
  ["opens","모집 시작일","date"],["closes","모집 마감일","date"],
  ["bank","은행","text"],["account","계좌번호","text"],["holder","예금주","text"]
] as const;

function formatFee(field: HTMLInputElement) {
  const raw = field.value;
  const invalid = /[^0-9,]/.test(raw) || raw.replaceAll(",", "").length > 10;
  field.setCustomValidity(invalid ? "회비는 원 단위 숫자로 입력해 주세요." : "");
  if (invalid) return;
  const digits = raw.replace(/\D/g, "");
  const before = raw.slice(0, field.selectionStart ?? raw.length).replace(/\D/g, "").length;
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (raw === formatted) return;
  field.value = formatted;
  // 쉼표 개수가 바뀌어도 방금 편집한 숫자 옆에 커서를 유지합니다.
  let caret = 0;
  for (let count = 0; count < before; caret++) {
    if (formatted[caret] !== ",") count++;
  }
  field.setSelectionRange(caret, caret);
}

export function ReapplySettings({ cohort, settings, defaults, preview = false }: { cohort: string; settings: Terms[]; defaults?: Pick<Terms,"bank"|"account"|"holder"|"refund"|"fee">; preview?: boolean }) {
  const previous = settings.filter(row => parseInt(row.cohort) < parseInt(cohort))
    .sort((a,b) => parseInt(b.cohort) - parseInt(a.cohort))[0] ?? defaults;
  const terms: Partial<Terms> = settings.find(row => row.cohort === cohort) ?? {
    bank: previous?.bank, account: previous?.account, holder: previous?.holder, refund: previous?.refund,
    fee: cohort === "2기" ? defaults?.fee : undefined
  };
  const [message,action,pending] = useActionState(saveTerms.bind(null, cohort),"");
  return <section id="reapply" className={card}>
    <h2 className="text-xl font-semibold">{cohort} 모집 기간 및 초대장 회비</h2>
    <p className="text-sm leading-6">모집 시작일 0시부터 마감일 밤 12시까지 신규 인터뷰 예약과 기존 회원 재참여 신청을 함께 받습니다(한국 시간). 모임 일정이 없어도 초대장에서 회비와 계좌를 확인할 수 있어요. 입금 기한은 신규 회원은 인터뷰 합격 후, 기존 회원은 재참여 신청 후 2~3일 이내로 정해 문자로 개별 안내해 주세요. 모집 마감 후에도 초대장에서 입금 확인을 요청할 수 있어요.</p>
    <form action={preview ? undefined : action} onSubmit={preview ? e => e.preventDefault() : submitWithoutReset(action)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.slice(0,2).map(([name,label,type]) => <label key={name} className="min-w-0">{label}<input className={input} name={name} required type={type} defaultValue={terms[name]} /></label>)}
      </div>
      <h3 className="pt-2 text-lg font-semibold">참가비 및 입금 설정</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="min-w-0">회비 (원)
          <input id="fee" className={input + " scroll-mt-32"} name="fee" required inputMode="numeric"
            defaultValue={terms.fee?.toLocaleString("ko-KR")} onChange={event => formatFee(event.currentTarget)} />
        </label>
        {fields.slice(2).map(([name,label,type]) => <label key={name} className="min-w-0">{label}<input className={input} name={name} required type={type} defaultValue={terms[name]} /></label>)}
      </div>
      <label className="block">환불 안내<textarea name="refund" className={input} required maxLength={2000} rows={4} defaultValue={terms.refund} /></label>
      <button disabled={pending || preview} className="button button--primary">모집 설정 저장</button>
      <p role="status">{message}</p>
    </form>
  </section>;
}

const stages = ["전체","입금 대기","입금 확인 대기","신청서 작성 대기","신청서 제출","참여 확정"];
const stage = (row: Payment) => row.awaiting_payment ? 1 : row.status === "approved" ? 5 : row.application_id ? 4 : row.confirmed_at ? 3 : 2;

function SignupCard({ item, focused }: { item: Payment; focused: boolean }) {
  const [days,setDays] = useState(3);
  const signed = item.signed_at!;
  const due = formatSeoulDate(new Date(Date.parse(signed) + days * 86400000).toISOString());
  const amount = item.fee.toLocaleString("ko-KR") + "원";
  return <details className={card} open={focused}>
    <summary className="cursor-pointer leading-7">
      <strong>{item.name} · 재참여 신청</strong>　{item.source} → {item.cohort}
      <span className="block text-sm text-[var(--forest)]">입금 대기 · {amount} · {formatSeoulDateTime(signed)}</span>
    </summary>
    <p>연락처 {formatPhone(item.phone ?? "")}</p>
    <label className="block">문자에 넣을 입금 기한
      <select className={input} value={days} onChange={e => setDays(Number(e.target.value))}>
        <option value={2}>신청 2일 후</option><option value={3}>신청 3일 후</option>
      </select>
    </label>
    <p>입금 기한 {due} 밤 11시 59분까지</p>
    <AdminLinkCopyButton key={days} path={invitationPath(item.cohort) + "#registration"} label="입금 안내 문자 복사"
      messageBody={item.name + "님, READ ME " + item.cohort + " 재참여 신청을 받았습니다.\n" + due + " 밤 11시 59분까지 참가비 " + amount + "을 입금해 주세요.\n기존 계정으로 로그인한 뒤 아래 초대장에서 계좌를 확인하고, 입금 후 ‘입금했어요’를 눌러 주세요."} />
    <p className="text-sm">기한 선택은 복사할 문자에만 반영돼요. 복사한 문자를 직접 보내 주세요.</p>
  </details>;
}

function PaymentCard({ row: item, focused, onPreview }: { row: Payment; focused: boolean; onPreview?: (item: Payment) => void }) {
  const [message,action,pending] = useActionState(managePayment,"");
  const preview = !!onPreview;
  const guest = item.source === "신규";
  const path = preview ? "/membership/apply/2?preview=1&" + (guest ? "payment=preview" : "returning=1") : applicationPath(item.cohort) +
    (guest ? "?payment=" + item.application_token : "?returning=1");
  return <details className={card} open={focused}>
    <summary className="cursor-pointer leading-7">
      <strong>{item.name} · 입금자 {item.payer}</strong>　{item.source} → {item.cohort}
      <span className="block text-sm text-[var(--forest)]">{stages[stage(item)]} · {item.fee.toLocaleString("ko-KR")}원 · {formatSeoulDateTime(item.requested_at)}</span>
    </summary>
    {item.signed_at && <p>재참여 신청 {formatSeoulDateTime(item.signed_at)}</p>}
    {item.email && <p>{item.email}{item.phone && " · " + formatPhone(item.phone)}</p>}
    {item.confirmed_at && !item.application_id && (preview || !guest || item.application_token) && <div>
      <p className="mb-2">{guest ? "인터뷰 기록과 입금자명을 대조하고 본인에게만 전용 링크를 문자로 보내 주세요." : "기존 계정으로 로그인해 작성하는 링크입니다. 문자로 보내 주세요."}</p>
      <AdminLinkCopyButton key={item.application_token} path={path} label="가입 신청서 링크 복사" />
    </div>}
    {item.confirmed_at && <p>입금 확인 {formatSeoulDateTime(item.confirmed_at)}</p>}
    <form action={preview ? undefined : action} onSubmit={e => {
      const task = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
      e.preventDefault();
      if (task === "confirm" && !window.confirm(item.name + "님의 실제 입금을 확인하셨나요? 확인 후 신청서 링크를 복사할 수 있어요. 자동으로 발송되지 않습니다.")) return e.preventDefault();
      if (task === "undo" && !window.confirm("확인을 취소하면 신청서 작성 권한이 닫힙니다. 취소할까요?")) return e.preventDefault();
      if (!preview && task) {
        const data = new FormData(e.currentTarget);
        data.set("operation",task);
        startTransition(() => action(data));
      }
      if (onPreview && (task === "confirm" || task === "undo")) onPreview({...item,confirmed_at: task === "confirm" ? new Date().toISOString() : null});
    }} className="space-y-4">
      <input type="hidden" name="id" value={item.id} />
      <fieldset disabled={pending} className="flex min-w-0 flex-wrap gap-3">
        {!item.confirmed_at && <button name="operation" value="confirm" className="button button--primary">입금 확인</button>}
        {item.confirmed_at && !item.application_id && <button name="operation" value="undo" className="button button--ghost">입금 확인 취소</button>}
        {item.confirmed_at && item.status === "approved" && <ConfirmationCopyButton cohort={item.cohort} returning={item.source !== "신규"} />}
        {item.application_id && <Link className="button button--ghost" href={preview ? "/preview/reapply?view=" + (item.status === "approved" ? "returningApproved" : "applications") : "/admin/applications?application=" + item.application_id + "#application-" + item.application_id}>신청서 보기</Link>}
      </fieldset>
      <label className="block">운영자 메모<textarea name="note" className={input} maxLength={1000} defaultValue={item.note} /></label>
      <button disabled={pending || preview} name="operation" value="note" className="button button--ghost">메모 저장</button>
      <p role="status">{message}</p>
    </form>
  </details>;
}

export function PaymentList({ rows, focus, preview = false }: { rows: Payment[]; focus?: string; preview?: boolean }) {
  const [samples,setSamples] = useState(rows);
  const payments = preview ? samples : rows;
  const selected = payments.find(row => row.id === focus);
  const cohorts = [...new Set(rows.map(row => row.cohort))];
  const [cohort,setCohort] = useState(selected?.cohort ?? rows.find(r => !r.confirmed_at)?.cohort ?? cohorts[0]);
  const [filter,setFilter] = useState(0);
  const list = payments.filter(r => r.cohort === cohort).sort((a,b) => Number(b === selected) - Number(a === selected) || stage(a)-stage(b));
  const visible = list.filter(r => !filter || stage(r) === filter);
  return <section className="space-y-4">
    <h2 className="text-xl font-semibold">입금 관리</h2>
    {!!rows.length && <label className="block max-w-52">신청 기수<select className={input} value={cohort} onChange={e => {setCohort(e.target.value); setFilter(0);}}>{cohorts.map(c => <option key={c}>{c}</option>)}</select></label>}
    <div className="flex flex-wrap gap-2">{stages.map((label,i) => <button key={i} aria-pressed={filter === i} onClick={() => setFilter(i)} className={filter === i ? "button button--primary" : "button button--ghost"}>{label} {list.filter(r => !i || stage(r) === i).length}</button>)}</div>
    {visible.map(row => row.awaiting_payment ? <SignupCard key={row.id} item={row} focused={row === selected} /> : <PaymentCard key={row.id} row={row} focused={row === selected}
      onPreview={preview ? updated => setSamples(old => old.map(r => r.id === updated.id ? updated : r)) : undefined} />)}
    {!visible.length && <p>해당하는 입금 확인 요청이 없습니다.</p>}
  </section>;
}
