import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { pushKinds } from "@/data/pushKinds";
import { isPushKind, pushSamples, testLink } from "@/data/pushSamples";
import { requireAdmin } from "@/lib/admin/access";
import { notificationsTest } from "@/lib/membership/notificationMode";

export const metadata = { title: "테스트 알림 상세", robots: { index: false, follow: false } };

export default async function TestPushDetail({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!notificationsTest || !isPushKind(kind) || !await requireAdmin("/admin/notifications/" + kind)) notFound();

  return <main className="mx-auto max-w-xl px-5 py-12">
    <p className="eyebrow">테스트 모드 · 회원 발송 차단 중</p>
    <div className="my-6 rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-6">
      <p className="flex items-center gap-2 text-sm font-semibold" role="status">
        <CheckCircle2 size={20} aria-hidden /> 알림 상세 화면으로 이동했어요.
      </p>
      <h1 className="mb-3 mt-7 text-3xl font-semibold">{pushKinds[kind]}</h1>
      <p className="leading-7">{pushSamples[kind]}</p>
    </div>
    <Link href={testLink(kind)} className="button button--primary">알림 테스트로 돌아가기</Link>
  </main>;
}
