"use client";

import { WithdrawalReview, type Withdrawal } from "./WithdrawalReview";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, LockKeyhole, RotateCw, ShieldCheck } from "lucide-react";
import { disposeRecords } from "@/app/admin/privacy/actions";
import { formatSeoulDate, formatSeoulDateTime } from "@/lib/admin/format";

const types = { cancelled: "인터뷰 취소", rejected: "가입 거절", past: "미참여 확인", absent: "무단 불참" };
type Candidate = {
  token: string; kind: keyof typeof types; name: string; date: string;
  suffix?: string | null; cohort?: string; synced?: boolean; hold?: string | null;
};
type Overview = { rows: Candidate[]; history: { disposed_at: string; total: number }[] };

function reason(row: Candidate) {
  if (row.hold) return "무단 불참 제한 중 · " + formatSeoulDate(row.hold) + " 0시부터 검토할 수 있어요.";
  if (row.kind === "absent") return "신청 제한 3개월이 끝났어요.";
  if (row.kind === "past") return "지난 예약입니다. 실제 참석과 결과 안내, 미참여 여부를 확인하세요.";
  if (row.kind === "rejected") return "거절 안내와 문의 처리가 끝났는지 확인하세요.";
  return row.synced ? "일정·문서에 취소 반영 기록이 있어요." : "취소 반영 기록이 부족해요. 일정과 문서를 직접 확인하세요.";
}

export function DisposalReview({ overview, withdrawals, preview = false }: { overview: Overview; withdrawals: Withdrawal[] | null; preview?: boolean }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [sample, setSample] = useState(overview);
  const { rows, history } = preview ? sample : overview;
  const [filter, setFilter] = useState("all");
  const [tokens, setTokens] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const [final, setFinal] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const selected = rows.filter(row => tokens.includes(row.token) && !row.hold);
  const visible = rows.filter(row => filter === "all" || row.kind === filter);
  const phrase = selected.length + "건 파기";
  const checks = [
    ["closed", "처리 결과를 안내했고 남은 문의나 환불 업무가 없습니다."],
    ["notion", "노션의 업무·명단 기록을 확인하고 정리했습니다."],
    ["google", "구글 문서와 캘린더의 관련 기록을 확인하고 정리했습니다."],
    ["mail", "메일과 기타 사본을 확인하고 정리했습니다."],
    ["retention", "선택한 자료에 추가로 보존해야 할 정보가 없습니다."]
  ];
  if (selected.some(row => row.kind === "past")) checks.push(["nonmember", "미참여 확인 대상은 실제 인터뷰 후 참여하지 않은 분입니다."]);
  if (selected.some(row => row.kind === "cancelled" && !row.synced)) checks.push(["manual", "취소 반영 기록이 부족한 건은 외부 일정과 문서에서 취소 여부를 직접 확인했습니다."]);

  function reset() {
    setTokens([]);
    setFinal(false);
    setConfirmation("");
    dialog.current?.close();
  }

  function submit(form: FormData) {
    if (pending || !selected.length || selected.length !== tokens.length) return;
    if (!final) { setFinal(true); return; }
    if (confirmation !== phrase) return;
    start(async () => {
      if (preview) {
        setSample({ rows: rows.filter(row => !tokens.includes(row.token)),
          history: [{ disposed_at: new Date().toISOString(), total: tokens.length }, ...history] });
      } else {
        const result = await disposeRecords(tokens, form.getAll("checks").map(String), confirmation)
          .catch(() => ({ error: "연결이 끊겼어요. 새로고침 후 파기 이력을 확인하세요." }));
        if (result.error) { setMessage(result.error); reset(); return; }
        router.refresh();
      }
      setMessage(preview ? "예시 " + phrase + "를 체험했어요. 실제 데이터는 변경되지 않았습니다." : "홈페이지 기록 " + phrase + "를 완료했습니다.");
      reset();
    });
  }

  return (
    <main className="mx-auto max-w-5xl break-keep px-6 py-12 [overflow-wrap:anywhere] max-[430px]:px-4">
      {preview ? <p className="mb-8 rounded-2xl bg-[var(--sage)] p-4 text-sm leading-6">로컬 미리보기 · 모두 예시입니다. 파기를 눌러도 실제 데이터는 바뀌지 않으며 새로고침하면 초기화됩니다.</p>
        : <Link href="/admin" className="mb-8 inline-flex items-center gap-2 text-sm"><ArrowLeft size={15} /> 운영자 공간</Link>}
      <p className="eyebrow">READ ME · PRIVACY</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-4xl font-medium tracking-tight">개인정보 관리</h1>
        <button className="button button--ghost" disabled={pending} onClick={() => window.location.reload()}><RotateCw size={15} /> 다시 조회</button>
      </div>
      <WithdrawalReview rows={withdrawals} preview={preview} />
      <p className="mt-4 leading-7 text-[var(--muted)]">아래 목록에서는 업무가 끝난 기록만 선택해 주세요. 회원 계정과 독서 기록, 승인·대기 중인 가입 신청서는 제외됩니다.</p>
      <div className="mt-7 grid grid-cols-4 gap-3 max-[820px]:grid-cols-2">
        {Object.entries(types).map(([kind, label]) => (
          <button type="button" key={kind} aria-pressed={filter === kind} disabled={pending}
            onClick={() => { setFilter(filter === kind ? "all" : kind); setTokens([]); }}
            className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 text-left aria-pressed:border-[var(--forest)] aria-pressed:bg-[var(--sage)] max-[430px]:p-4">
            <span className="block text-sm">{label}</span>
            <strong className="mt-2 block text-2xl text-[var(--forest)]">{rows.filter(r => r.kind === kind).length}건</strong>
          </button>
        ))}
      </div>
      <div className="mt-9 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">파기 검토 · {visible.length}건</h2>
        {filter !== "all" && <button className="text-sm underline underline-offset-4" onClick={() => { setFilter("all"); setTokens([]); }}>전체 보기</button>}
      </div>
      <p className="my-3 text-sm leading-6 text-[var(--muted)]">이름 옆 숫자는 전화번호 끝 네 자리입니다. 거절 건은 검토일, 인터뷰는 예약한 일정으로 표시합니다. 분류를 바꾸면 선택이 해제됩니다.</p>
      {message && <p role="status" className="my-4 rounded-2xl bg-[var(--sage)] p-4">{message}</p>}
      <div className="divide-y divide-[var(--line)] rounded-[24px] border border-[var(--line)] bg-[var(--paper)]">
        {!visible.length && <p className="p-6">검토할 기록이 없습니다.</p>}
        {visible.map(row => (
          <label key={row.token} className="flex items-start gap-4 p-5 max-[430px]:gap-3 max-[430px]:p-4">
            <input type="checkbox" disabled={!!row.hold || pending || (tokens.length >= 100 && !tokens.includes(row.token))}
              checked={tokens.includes(row.token)} className="mt-1 size-4 shrink-0 accent-[var(--forest)]"
              onChange={e => { setMessage(""); setTokens(e.target.checked ? [...tokens, row.token] : tokens.filter(t => t !== row.token)); }} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong>{row.name}{row.suffix && " · " + row.suffix}</strong>
                <span className="rounded-full bg-[var(--sand)] px-3 py-1 text-xs">{row.cohort} {types[row.kind]}</span>
                <span className="ml-auto text-xs text-[var(--muted)] max-[430px]:ml-0 max-[430px]:w-full">{formatSeoulDateTime(row.date)}</span>
              </span>
              <span className="mt-2 block text-sm leading-6 text-[var(--muted)]">{row.hold && <LockKeyhole size={14} className="mr-1 inline" />}{reason(row)}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
        <span className="text-sm">{selected.length}건 선택 · 한 번에 최대 100건</span>
        <button disabled={pending || !selected.length} className="button button--primary disabled:opacity-40"
          onClick={() => { setFinal(false); setConfirmation(""); dialog.current?.querySelector("form")?.reset(); dialog.current?.showModal(); }}>
          <ShieldCheck size={16} /> 선택한 기록 검토
        </button>
      </div>
      <p className="mt-4 text-sm leading-6 text-[var(--muted)]">홈페이지의 예약·신청 원본과 연결된 예약 동기화 기록만 파기합니다. 노션, 구글 문서·캘린더, 메일은 별도로 정리해 주세요.</p>
      <section className="mt-10 border-t border-[var(--line)] pt-6">
        <h2 className="text-xl font-semibold">파기 이력</h2>
        <p className="my-3 text-sm text-[var(--muted)]">처리 일시와 건수만 기록합니다. 최근 10회까지 표시합니다.</p>
        {!history.length && <p>아직 처리 이력이 없습니다.</p>}
        {history.slice(0,10).map((h,i) => <p key={i} className="flex justify-between border-b border-[var(--line)] py-3 text-sm"><span>{formatSeoulDateTime(h.disposed_at)}</span><strong>{h.total}건</strong></p>)}
      </section>
      <dialog ref={dialog} aria-labelledby="review-title" onCancel={e => { if (pending) e.preventDefault(); }}
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(92vw,540px)] overflow-auto rounded-[24px] bg-[var(--paper)] p-6 text-[var(--ink)] backdrop:bg-black/40">
        <form onSubmit={event => { event.preventDefault(); submit(new FormData(event.currentTarget)); }}>
          <h2 id="review-title" className="text-xl font-semibold">{preview && "[예시] "}{final ? "최종 파기 확인" : "파기 전 확인"}</h2>
          <ul className="my-4 max-h-36 overflow-auto rounded-xl bg-[var(--cream)] p-3 text-sm leading-6">
            {selected.map(r => <li key={r.token}>{r.name} {r.suffix} · {types[r.kind]} · {formatSeoulDateTime(r.date)}</li>)}
          </ul>
          <div hidden={final}>
            <p className="mb-3 text-sm">선택한 모든 건에 대해 정리했거나 해당 기록이 없는 경우에만 체크하세요.</p>
            {checks.map(([id,label]) => <label key={id} className="flex items-start gap-3 py-2 text-sm leading-6">
              <input type="checkbox" name="checks" value={id} required className="mt-1 size-4 shrink-0 accent-[var(--forest)]" />{label}
            </label>)}
          </div>
          {final && <label className="block text-sm leading-7">홈페이지에서 파기한 기록은 되돌릴 수 없습니다. 아래에 <strong>{phrase}</strong>를 입력해 주세요.
            <input autoComplete="off" value={confirmation} onChange={e => setConfirmation(e.target.value)} className="mt-3 block w-full rounded-xl border border-[var(--line)] p-3" />
          </label>}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" className="button button--ghost" disabled={pending} onClick={() => dialog.current?.close()}>취소</button>
            <button type="submit" disabled={pending || (final && confirmation !== phrase)} className="button button--primary disabled:opacity-40">{pending ? "처리 중…" : final ? (preview ? "예시 파기" : "영구 파기") : "다음 단계"}</button>
          </div>
        </form>
      </dialog>
    </main>
  );
}
