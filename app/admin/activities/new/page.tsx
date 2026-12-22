import Link from "next/link";
import { requireAdmin, supabaseNotConfiguredMessage } from "@/lib/admin/access";
import { AdminActivityEditor } from "@/components/activities/AdminActivityEditor";

export const metadata = { title: "새 모임 등록" };

export default async function NewActivityPage() {
  const db = await requireAdmin("/admin/activities/new");
  return <main className="activity-page"><Link href="/admin/activities">← 모임 관리</Link><h1>새 모임 등록</h1><p className="activity-lead">모임을 진행할 가이드를 선택해 주세요. ‘작성 중’으로 저장하면 회원에게 보이지 않습니다.</p>{db ? <AdminActivityEditor db={db} /> : <p>{supabaseNotConfiguredMessage}</p>}</main>;
}
