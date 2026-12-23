"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { pushKinds } from "@/data/pushKinds";
import { pushSamples, type PushKind } from "@/data/pushSamples";
import { sendTestPush } from "./actions";

export function TestPushForm({ publicKey, initial }: { publicKey: string | null; initial: PushKind }) {
  const [kind, setKind] = useState(initial);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(delayed: boolean) {
    if (!publicKey || busy) return;
    if (!("serviceWorker" in navigator && "Notification" in window && "PushManager" in window)) {
      setStatus("이 브라우저에서는 푸시를 사용할 수 없어요. 아이폰은 홈 화면에서, 안드로이드는 Chrome에서 열어 주세요.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      if (await Notification.requestPermission() !== "granted") {
        setStatus("알림이 차단됐어요. 기기 또는 브라우저 설정에서 READ ME 알림을 허용해 주세요.");
        return;
      }
      await navigator.serviceWorker.register("/member-push.js", { updateViaCache: "none" });
      const manager = (await navigator.serviceWorker.ready).pushManager;
      const sub = await manager.getSubscription() ?? await manager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      const result = await sendTestPush(kind, sub.toJSON(), delayed);
      if (result === "expired") await sub.unsubscribe();
      setStatus({
        scheduled: "30초 뒤 이 기기로만 보내도록 예약했어요. 이제 홈 화면으로 나가서 알림을 기다려 주세요.",
        accepted: "푸시 서비스가 전송 요청을 접수했어요. 이 기기의 알림을 눌러 같은 예시가 열리는지 확인해 주세요.",
        expired: "기기 등록이 만료됐어요. 다시 보내 주세요.",
        invalid: "기기 등록 정보를 확인할 수 없어요. 지원되는 브라우저에서 다시 시도해 주세요.",
        denied: "운영자 권한과 테스트 모드를 확인해 주세요.",
        failed: "푸시 서비스에 전송하지 못했어요. 잠시 후 다시 시도해 주세요."
      }[result]);
      if (result === "accepted") {
        window.dispatchEvent(new CustomEvent("readme-test-push", { detail: kind }));
      }
    } catch {
      setStatus("기기 등록이나 전송에 실패했어요. 알림 권한과 인터넷 연결을 확인해 주세요.");
    } finally { setBusy(false); }
  }

  return <section className="mt-7 grid gap-5 rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-5">
    <label className="grid gap-2 text-sm font-semibold">알림 종류
      <select className="rounded-xl border border-[var(--line)] p-3" disabled={busy} value={kind}
        onChange={e => { setKind(e.target.value as PushKind); setStatus(""); }}>
        {Object.entries(pushKinds).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <div className="rounded-2xl bg-[var(--cream)] p-4">
      <strong className="flex items-center gap-2 text-sm"><Bell size={16} /> READ ME</strong>
      <p className="mt-2 text-sm leading-6">[테스트] {pushSamples[kind]}</p>
    </div>
    <button type="button" disabled={!publicKey || busy} className="button button--primary" onClick={() => send(false)}>{busy ? "요청 중…" : "이 기기에 테스트 알림 보내기"}</button>
    <button type="button" disabled={!publicKey || busy} className="button border border-[var(--line)]" onClick={() => send(true)}>30초 뒤 이 기기로 받기</button>
    {(!publicKey || status) && <p className="text-sm leading-6" role="status">{publicKey ? status : "서버 푸시 키 설정이 필요해요."}</p>}
  </section>;
}
