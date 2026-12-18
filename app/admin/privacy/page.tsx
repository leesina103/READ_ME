import Link from "next/link";
import { requireAdmin } from "@/lib/admin/access";
import { DisposalReview } from "@/components/DisposalReview";

export const metadata = { title: "개인정보 관리", robots: { index: false, follow: false } };

export default async function PrivacyAdminPage() {
  const admin = await requireAdmin("/admin/privacy");
  const result = await admin?.rpc("admin_disposal_overview");
  if (!result?.data || result.error) return (
    <main className="section section-shell">
      <Link href="/admin">← 운영자 공간</Link>
      <h1 className="mt-6 text-3xl">개인정보 관리</h1>
      <p role="alert" className="mt-4">파기 검토 목록을 불러오지 못했습니다. 관리자 연결과 데이터베이스 업데이트를 확인해 주세요.</p>
    </main>
  );
  const withdrawals = await admin?.rpc("admin_withdrawals");
  return <DisposalReview withdrawals={withdrawals?.error ? null : withdrawals?.data} overview={result.data} />;
}
