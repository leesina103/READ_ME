import { notFound } from "next/navigation";
import { ApplicationReviewList } from "@/components/ApplicationReviewList";

export const metadata = { title: "유입 경로 통계 미리보기", robots: { index: false, follow: false } };

export default function PreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-16 md:py-24">
      <h1 className="font-serif text-4xl">참여 신청 관리</h1>
      <p className="mb-8 mt-4 text-[var(--muted)]">로컬 미리보기 · 기수별 예시 통계입니다. 유입 경로 통계를 눌러 펼쳐 보세요.</p>
      <ApplicationReviewList applications={[]} totals={[
        { cohort: "1기", source: "", total: 10 },
        { cohort: "1기", source: "인스타그램", total: 6 },
        { cohort: "1기", source: "지인 소개", total: 4 },
        { cohort: "1기", source: "기타", total: 2 },
        { cohort: "2기", source: "", total: 5 },
        { cohort: "2기", source: "에브리타임", total: 3 },
        { cohort: "2기", source: "지인 소개", total: 2 }
      ]} />
    </main>
  );
}
