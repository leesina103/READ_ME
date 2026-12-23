import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/access";
import { notificationsTest } from "@/lib/membership/notificationMode";
import { pushKeys } from "@/lib/membership/push";
import { isPushKind } from "@/data/pushSamples";
import { TestPushForm } from "./TestPushForm";

export const metadata = { title: "알림 테스트", robots: { index: false, follow: false } };
export const maxDuration = 60;

export default async function TestNotifications({ searchParams }: { searchParams: Promise<{ sample?: string; from?: string }> }) {
  if (!notificationsTest || !await requireAdmin("/admin/notifications")) notFound();
  const { sample, from } = await searchParams;
  const selected = isPushKind(sample) ? sample : "meeting";
  return <main className="mx-auto max-w-xl px-5 py-12">
    <Link href="/admin" className="text-sm">← 운영자 공간</Link>
    <p className="eyebrow mt-8">테스트 모드 · 회원 발송 차단 중</p>
    <h1 className="my-4 text-3xl font-semibold">알림 테스트</h1>
    {from === "push" && isPushKind(sample) && <p role="status" className="mb-4 rounded-xl bg-[var(--cream)] p-4 font-semibold">푸시 알림에서 해당 예시로 이동했어요.</p>}
    <p className="leading-7">지금 이 페이지를 연 기기 한 대로만 보냅니다. 실제 게시글이나 공지는 등록되지 않아요.</p>
    <TestPushForm key={selected} initial={selected} publicKey={pushKeys()?.publicKey ?? null} />
    <p className="mt-5 text-sm leading-6 text-[var(--muted)]">아이폰은 Safari에서 공유 → 홈 화면에 추가 후, 홈 화면의 READ ME 아이콘으로 열어 운영자 계정으로 로그인해 주세요.</p>
  </main>;
}
