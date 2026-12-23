import type { Metadata } from "next";
import Link from "next/link";
import { PaymentList } from "@/components/ReapplyAdmin";
import type { Payment } from "@/lib/membership/reapply";
import { ArrowLeft } from "lucide-react";
import { ApplicationReviewList, type MembershipApplication } from "@/components/ApplicationReviewList";
import { requireAdmin, supabaseNotConfiguredMessage } from "@/lib/admin/access";

export const metadata: Metadata = {
  title: "참여 신청 관리",
  description: "READ ME 참여 현황을 확인하고 가입 신청서를 검토합니다.",
  robots: { index: false, follow: false }
};

export default async function AdminApplicationsPage({ searchParams }: { searchParams: Promise<{ tab?: string; payment?: string; application?: string }> }) {
  const { tab, payment, application } = await searchParams;
  const paymentsTab = tab === "payments";
  const path = "/admin/applications?tab=payments";
  const supabase = await requireAdmin(paymentsTab ? path + (payment ? "&payment=" + encodeURIComponent(payment) : "") : "/admin/applications");
  let applications: MembershipApplication[] = [];
  let loadError = "";
  let archiveError = false;

  const [totals, archived, current, payments] = await Promise.all([
    supabase?.rpc("admin_referral_totals"),
    supabase?.rpc("admin_archived_applications"),
    supabase?.rpc("admin_list_membership_applications"),
    supabase?.rpc("admin_reapply_queue")
  ]);

  if (!supabase || !current) {
    loadError = supabaseNotConfiguredMessage;
  } else {
    const { data, error } = current;
    archiveError = !!archived?.error || !Array.isArray(archived?.data);
    if (error) loadError = "신청 목록을 불러오지 못했습니다. 데이터베이스 마이그레이션 적용 여부를 확인해 주세요.";
    else applications = [...(data ?? []), ...(archiveError ? [] : archived?.data ?? [])];
  }

  const rows = (payments?.data ?? []) as Payment[];
  const paid = new Set(rows.map(r => r.application_id));
  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-16 md:py-24">
      <Link href="/admin" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--muted)]">
        <ArrowLeft size={16} /> 운영자 공간으로 돌아가기
      </Link>
      <div className="mt-8">
        <p className="eyebrow">MEMBERSHIP APPLICATIONS</p>
        <h1 className="mt-5 font-serif text-4xl font-medium tracking-[-0.04em] sm:text-5xl">참여 신청 관리</h1>
        <p className="mt-4 max-w-2xl text-[var(--muted)]">입금을 확인한 뒤 가입 신청서 링크를 복사해 문자로 보내 주세요. 신청서를 승인한 뒤 참여 확정 문자를 복사해 직접 보내 주세요. 재참여 회원은 다음 모임의 자리를 먼저 확보하고 현재 기수가 끝나면 기존 계정으로 전환됩니다.</p>

      </div>
      <nav aria-label="참여 신청 관리" className="my-8 flex flex-wrap gap-3">
        <Link className={paymentsTab ? "button button--primary" : "button button--ghost"} href={path}>참여 현황 {payments?.error ? "" : rows.filter(r => !r.confirmed_at).length}</Link>
        <Link className={!paymentsTab ? "button button--primary" : "button button--ghost"} href="/admin/applications">신청서 검토 {applications.filter(a => a.status === "pending").length}</Link>
      </nav>
      {payments?.error && <p role="alert">입금 내역을 불러오지 못했습니다. 입금 상태를 확인한 후 승인해 주세요.</p>}
      <section className="mt-10">
        {paymentsTab && payments ? payments.error ? null : <PaymentList key={payment} rows={rows} focus={payment} /> : loadError ? (
          <div className="rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-7 text-sm leading-6 text-[var(--ink)]">{loadError}</div>
        ) : (
          <ApplicationReviewList archiveError={archiveError} focus={Number(application)} applications={applications.map(a => ({ ...a, paid: paid.has(a.id) }))} totals={totals?.error ? null : totals?.data ?? []} />
        )}
      </section>
    </main>
  );
}
