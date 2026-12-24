"use client";

import { ArrowLeft, Bell, Settings, X } from "lucide-react";
import { pushKinds } from "@/data/pushKinds";
import { isPushKind, pushSamples } from "@/data/pushSamples";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { pushGuideAccount, notifications, pushDevice, type MemberNotification } from "@/app/notification-actions";

const pushGroups = [
  { label: "바로 받기", kinds: ["books", "writing", "activity", "notice", "comment", "change"] },
  { label: "오전 9시 · 한국 시간", kinds: ["question", "deadline", "record", "meeting"] }
] as const;

async function currentDeviceSettings() {
  if (!("serviceWorker" in navigator && "PushManager" in window)) return false;
  const registration = await navigator.serviceWorker.getRegistration("/");
  const sub = await registration?.pushManager.getSubscription();
  return sub ? pushDevice("check", sub.toJSON()) : false;
}

function PushSetting({ publicKey, preview, previewGuide }: { publicKey: string | null; preview: boolean; previewGuide: boolean }) {
  const [enabled, setEnabled] = useState(preview && !previewGuide);
  const [muted, setMuted] = useState<string[]>([]);
  const [busy, setBusy] = useState(!preview);
  const [message, setMessage] = useState("");
  const supported = preview || ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
  useEffect(() => {
    if (!publicKey || !supported) return;
    async function check() {
      const active = await currentDeviceSettings();
      if (active === null) throw new Error();
      setEnabled(!!active);
      setMuted(active || []);
    }
    check().catch(() => setMessage("알림 설정을 확인하지 못했어요.")).finally(() => setBusy(false));
  }, [publicKey, supported]);

  async function toggle() {
    if (preview) { setEnabled(!enabled); setMuted([]); return; }
    if (!publicKey) return;
    setBusy(true);
    setMessage("");
    try {
      if (!enabled && await Notification.requestPermission() !== "granted") {
        setMessage("시크릿 창이라면 일반 창에서 다시 시도해 주세요. 일반 창에서는 브라우저의 사이트 설정에서 READ ME 알림을 허용해 주세요.");
        return;
      }
      await navigator.serviceWorker.register("/member-push.js");
      const manager = (await navigator.serviceWorker.ready).pushManager;
      const sub = await manager.getSubscription();
      if (enabled) {
        if (sub && await pushDevice("disable", sub.toJSON()) !== false) throw new Error();
        setEnabled(false);
        await sub?.unsubscribe();
      } else {
        const device = sub ?? await manager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
        if (!await pushDevice("enable", device.toJSON())) throw new Error();
        setMuted([]);
        setEnabled(true);
      }
    } catch {
      setMessage("알림 설정을 변경하지 못했어요. 기기 권한을 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  async function change(kind: string) {
    const next = muted.includes(kind) ? muted.filter(k => k !== kind) : [...muted, kind];
    if (preview) { setMuted(next); return; }
    setBusy(true);
    setMessage("");
    try {
      const device = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (!device || !await pushDevice("update", device.toJSON(), next)) throw new Error();
      setMuted(next);
    } catch {
      setMessage("설정을 저장하지 못했어요. 다시 시도해 주세요.");
    } finally { setBusy(false); }
  }
  return <section className="bell-push">
    <div className="flex items-center justify-between gap-2">
    <strong>이 기기에서 받기</strong>
    {!publicKey && !preview ? <p>푸시 알림을 준비 중이에요.</p> : !supported ?
      <p>이 환경에서는 푸시를 지원하지 않아요. 아이폰은 Safari에서 ‘공유 → 홈 화면에 추가’ 후 홈 화면에서 열어 주세요.</p> :
      <button className="button" type="button" disabled={busy} onClick={toggle}>{busy ? "확인 중…" : enabled ? "푸시 끄기" : "푸시 켜기"}</button>}
    </div>
    {message && <p role="status">{message}</p>}
    {enabled && pushGroups.map(group => <fieldset key={group.label} disabled={busy}>
      <legend>{group.label}</legend>
      <div className="grid grid-cols-2 gap-x-2">
        {group.kinds.map(kind => <label key={kind} className={kind === "change" || kind === "comment" ? "col-span-2" : ""}>
          <input type="checkbox" checked={!muted.includes(kind)} onChange={() => change(kind)} />{pushKinds[kind]}
        </label>)}
      </div>
    </fieldset>)}
    <p>모임 장소와 주소, 공지 제목이 잠금 화면에 표시될 수 있어요.</p>
  </section>;
}

export function NotificationBell({ examples, settings = false, testMode = false, previewGuide = false }: { examples?: MemberNotification[]; settings?: boolean; testMode?: boolean; previewGuide?: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const guide = useRef<HTMLDialogElement>(null);
  const [showSettings, setShowSettings] = useState(settings);
  const listScroll = useRef(0);
  const [items, setItems] = useState<MemberNotification[]>();
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState("");
  const unread = items?.filter(i => !i.seen) ?? [];
  useEffect(() => {
    if (!key || document.querySelector("dialog[open]")) return;
    let cancelled = false;
    async function showGuide() {
      const account = await pushGuideAccount();
      if (!account || cancelled) return;
      const marker = "readme:push-guide:" + account;
      if (localStorage.getItem(marker)) return;
      const active = await currentDeviceSettings();
      if (cancelled || active === null || !guide.current || localStorage.getItem(marker)) return;
      if (!active) {
        if (document.querySelector("dialog[open]")) return;
        guide.current.showModal();
      }
      localStorage.setItem(marker, "1");
    }
    void showGuide().catch(() => {});
    return () => { cancelled = true; };
  }, [key]);
  const load = useCallback(async (read: string[] = []) => {
    if (examples || testMode) {
      setItems(list => list?.map(i => read.includes(i.item) ? { ...i, seen: true } : i));
      return;
    }
    const result = await notifications(read).catch(() => null);
    setError(!result);
    setItems(result?.items);
    setKey(result?.key ?? null);
    return result;
  }, [examples, testMode]);
  useEffect(() => {
    if (testMode) {
      function receive(event: Event) {
        const kind = (event as CustomEvent).detail;
        if (!isPushKind(kind)) return;
        const sample = { item: "test:" + kind, title: "[테스트] " + pushKinds[kind], detail: pushSamples[kind],
          href: "/admin/notifications/" + kind, posted_at: new Date().toISOString(), seen: false };
        setItems(list => [sample, ...(list ?? []).filter(i => i.item !== sample.item)]);
      }
      setItems(list => list ?? []);
      window.addEventListener("readme-test-push", receive);
      return () => window.removeEventListener("readme-test-push", receive);
    }
    if (examples) {
      setItems(examples);
      if (previewGuide) guide.current?.showModal();
      else dialog.current?.showModal();
      setShowSettings(settings);
      return;
    }
    const post = path.match(/^\/membership\/community\/(\d+)$/);
    const notice = new URLSearchParams(location.search).get("notice");
    if (path === "/membership" && notice && /^[a-f0-9-]{36}$/.test(notice)) {
      const item = "notice:" + notice;
      setExpanded(item);
      dialog.current?.showModal();
      setShowSettings(false);
      void load([item]).then(() => requestAnimationFrame(() => document.getElementById(item)?.scrollIntoView({ block: "center" })));
    } else {
      const activity = path.match(/^\/membership\/activities\/([a-f0-9-]+)$/);
      const read = post ? ["post:" + post[1]] : activity ? ["activity:" + activity[1]] : [];
      const comment = new URLSearchParams(location.search).get("comment");
      if (post && comment && /^\d+$/.test(comment)) read.push("comment:" + comment);
      void load(read);
    }
    const refresh = () => { if (!document.hidden) void load(); };
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [path, load, examples, settings, testMode, previewGuide]);
  useEffect(() => {
    const panel = dialog.current;
    if (!panel?.open) return;
    panel.scrollTop = showSettings ? 0 : listScroll.current;
    panel.querySelector<HTMLButtonElement>(".bell-switch")?.focus({ preventScroll: true });
  }, [showSettings]);

  async function visit(item: MemberNotification) {
    if (!item.href) setExpanded(expanded === item.item ? "" : item.item);
    if (!item.seen) await load([item.item]);
    if (examples) return;
    if (item.href) {
      dialog.current?.close();
      router.push(item.href);
    }
  }
  return <>
    <button type="button" className="bell-toggle" aria-label={`알림, 읽지 않은 알림 ${unread.length}개`} onClick={() => {
      dialog.current?.showModal();
      void load();
    }}>
      <Bell size={21} />{unread.length > 0 && <span>{unread.length > 99 ? "99+" : unread.length}</span>}
    </button>
    <dialog ref={dialog} className="bell-panel" aria-label={showSettings ? "푸시 알림 설정" : "회원 알림"} onClose={() => { setShowSettings(false); setExpanded(""); listScroll.current = 0; }}>
      <div className="bell-heading">
        {showSettings ? <>
          <button type="button" className="bell-switch" aria-label="알림 목록으로 돌아가기" onClick={() => setShowSettings(false)}><ArrowLeft size={19} /></button>
          <h2>푸시 알림 설정</h2>
        </> : <>
          <h2>알림</h2>
          <button type="button" disabled={!unread.length} onClick={() => load(unread.map(i => i.item))}>모두 읽음</button>
          <button type="button" className="bell-switch" aria-label="푸시 알림 설정" title="푸시 알림 설정" onClick={() => {
            if (testMode) { dialog.current?.close(); router.push("/admin/notifications"); return; }
            listScroll.current = dialog.current?.scrollTop ?? 0;
            setShowSettings(true);
          }}><Settings size={18} /></button>
        </>}
        <button type="button" aria-label="알림 닫기" onClick={() => dialog.current?.close()}><X size={20} /></button>
      </div>
      {(!showSettings || examples) && <p className="bell-info">{testMode ? "테스트 모드 · 이 창에서 보낸 예시만 표시돼요." : examples ? "예시 화면이에요. 실제 설정은 바뀌지 않아요." : "최근 30일 동안의 소식이에요."}</p>}
      <div hidden={showSettings}>
      {error ? <button className="bell-row" onClick={() => load()}>알림을 불러오지 못했어요. 다시 시도하기</button> :
        !items?.length && <p className="bell-info">{items ? "아직 새 소식이 없어요." : "소식을 불러오는 중이에요."}</p>}
      {items?.map(i => <div key={i.item} id={i.item}>
        <button type="button" className="bell-row" data-unread={!i.seen} onClick={() => visit(i)} aria-expanded={i.href ? undefined : expanded === i.item}>
          <strong>{!i.seen && <span className="sr-only">읽지 않음 </span>}{i.title}</strong>
          <span>{i.href ? i.detail : expanded === i.item ? "공지 접기" : "공지 읽기"}</span>
          <small>{new Date(i.posted_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}</small>
        </button>
        {!i.href && expanded === i.item && <p className="bell-body">{i.detail}</p>}
      </div>)}
      </div>
      <div hidden={!showSettings}>
        {(showSettings || examples) && <PushSetting publicKey={key} preview={!!examples} previewGuide={previewGuide} />}
      </div>
    </dialog>
    <dialog ref={guide} className="bell-panel" aria-label="푸시 알림 안내">
      <div className="grid gap-4 p-6 text-left">
        <Bell className="text-[var(--forest)]" aria-hidden />
        <h2 className="text-xl font-semibold break-keep">독서모임 소식을 휴대폰으로 받아보세요</h2>
        <p className="text-sm leading-6 break-keep">사전 질문이 열리면 알려드려요. 모임 전날에는 시간과 장소도 보내드려요.</p>
        <p className="text-sm leading-6 break-keep text-[var(--muted)]">나중에 상단 종 아이콘의 설정에서 원하는 알림만 골라 받을 수 있어요.</p>
        <button type="button" className="button button--primary" onClick={() => {
          guide.current?.close();
          setShowSettings(true);
          dialog.current?.showModal();
        }}>알림 설정하기</button>
        <button type="button" className="min-h-11 cursor-pointer text-sm" onClick={() => guide.current?.close()}>닫기</button>
      </div>
    </dialog>
  </>;
}
