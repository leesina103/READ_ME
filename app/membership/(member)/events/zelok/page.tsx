import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { themeForCohort } from "@/data/cohortThemes";
import { requireActiveMembership } from "@/lib/membership/access";

export const metadata: Metadata = {
  title: "젤록 협업 이벤트",
  robots: { index: false, follow: false }
};

export default async function ZelokEventPage() {
  const member = await requireActiveMembership();
  if (member.cohortNumber !== 1) notFound();

  return (
    <main className="mx-auto max-w-3xl px-5 py-12 md:py-20">
      <Link href="/membership" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--muted)]">
        <ArrowLeft size={15} /> 멤버십 홈으로
      </Link>
      <article className="mt-6 overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--paper)]">
        <header className="bg-[var(--forest)] px-6 py-9 text-[var(--cream)] sm:px-10">
          <p className="text-xs font-bold tracking-[.14em]">READ ME × 젤록</p>
          <h1 className="mt-4 font-serif text-3xl font-medium sm:text-4xl">젤록 협업 이벤트</h1>
          <p className="mt-4 leading-7">1기 모임에서 함께 읽는 책으로 젤록에서 독서 기록을 나눠요.</p>
        </header>
        <div className="p-6 sm:p-10">
          <h2 className="text-xl font-semibold">참여 혜택</h2>
          <p className="mt-3 leading-7">아래 1기 토의 도서 네 권만 이벤트 대상이에요. 한 권당 <strong>5,000원</strong>을 드려요.</p>
          <ul className="mt-3 list-disc pl-5 leading-7">
            {themeForCohort(1).sessions.map(({ book }) => <li key={book}>{book}</li>)}
          </ul>
          <h2 className="mt-8 text-xl font-semibold">참여 안내</h2>
          <p className="mt-3 leading-7 text-[var(--muted)]">참여 방법과 지급 일정은 확정되는 대로 이 페이지에서 안내할게요.</p>
        </div>
      </article>
    </main>
  );
}
