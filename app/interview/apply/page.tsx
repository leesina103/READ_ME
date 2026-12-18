import { CohortLabel } from "@/components/CohortLabel";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { InterviewApplicationForm } from "@/components/InterviewApplicationForm";
import { currentMeeting } from "@/data/currentMeeting";
import { loadInterviewSlots } from "@/lib/interview/slots";
import { getHeaderState } from "@/lib/supabase/header-state";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "인터뷰 예약",
  description: "READ ME 인터뷰 날짜와 시간을 선택하고 예약합니다.",
  alternates: { canonical: "/interview/apply" }
};

export default async function InterviewApplyPage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const preview = process.env.NODE_ENV === "development" && (await searchParams).preview === "1";
  if (!preview && (await getHeaderState()).isMember) redirect("/membership");
  const { slots, loadFailed } = preview ? {
    loadFailed: false,
    slots: [1, 2].map(id => ({ id, available: true, startsAt: new Date(Date.now() + id * 86400000).toISOString().slice(0, 10) + "T19:00:00+09:00" }))
  } : await loadInterviewSlots();
  const firstCohort = currentMeeting.cohort === "1기";
  const closed = firstCohort && !loadFailed && !slots.some(slot => slot.available);

  return (
    <main className="interview-apply-page">
      <section className="section interview-apply-hero">
        <div className="section-shell">
          <Link href="/interview" className="text-link"><ArrowLeft size={15} /> 인터뷰 안내</Link>
          <div className="interview-apply-heading">
            <div>
              <p className="eyebrow">BOOK AN INTERVIEW · <CohortLabel>{currentMeeting.cohort}</CohortLabel></p>
              <h1>인터뷰 예약</h1>
            </div>
          </div>
          {preview ? <p role="status">로컬 미리보기 · 예시 일정이며 실제 예약은 되지 않습니다.</p> : firstCohort && (
            <aside className="interview-deadline" aria-label="1기 인터뷰 마감 안내">
              <h2>{closed ? "1기 인터뷰 예약이 마감됐어요." : "1기 인터뷰는 12월 16일(수)까지만 진행해요."}</h2>
              {closed ? (
                <p>READ ME 2기 모집이 곧 시작됩니다.<br />다음 이야기에서 만나요.</p>
              ) : (
                <p>1기 시작 12월 14일(월) <span>첫 모임 12월 18일(금), 19일(토)</span></p>
              )}
            </aside>
          )}
          <aside className="interview-apply-note" aria-label="인터뷰 예약 및 변경 안내">
            <p>기존 회원은 인터뷰 없이 <Link href="/membership" className="underline">멤버십 홈에서 재참여 신청</Link>을 해 주세요.</p>
            {!closed && (
              <>
                <h2>1:1 온라인 · {currentMeeting.interview.duration}</h2>
                <p>편한 날짜와 시간을 선택해 주세요.<br />예약 시간과 안내 페이지는 문자로 보내드려요.</p>
              </>
            )}
            <p className="interview-apply-note__manage"><strong>이미 예약하셨나요?</strong><br />예약 완료 화면이나 문자로 받은<br />‘예약 변경·취소’ 링크로 접속해 주세요.</p>
          </aside>
        </div>
      </section>

      {!closed && (
        <section className="section section--paper interview-apply-section">
          <div className="section-shell interview-apply-layout">
            <InterviewApplicationForm preview={preview} slots={slots} loadFailed={loadFailed} />
          </div>
        </section>
      )}
    </main>
  );
}
