import { CohortLabel } from "@/components/CohortLabel";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { InterviewApplicationForm } from "@/components/InterviewApplicationForm";
import { invitationPath } from "@/lib/membership/reapply";
import { currentMeeting } from "@/data/currentMeeting";
import { loadInterviewSlots } from "@/lib/interview/slots";
import { getHeaderState, recruitmentOpen } from "@/lib/supabase/header-state";

export const metadata: Metadata = {
  title: "인터뷰 예약",
  description: "READ ME 인터뷰 날짜와 시간을 선택하고 예약합니다.",
  alternates: { canonical: "/interview/apply" }
};

export default async function InterviewApplyPage({ searchParams }: { searchParams: Promise<{ preview?: string; member?: string }> }) {
  const preview = process.env.NODE_ENV === "development" && (await searchParams).preview === "1";
  const header = preview ? null : await getHeaderState();
  const member = preview ? (await searchParams).member === "1" : !!header?.isMember;
  const invitation = invitationPath(currentMeeting.nextCohort);
  const open = preview || await recruitmentOpen();
  const { slots, loadFailed } = preview ? {
    loadFailed: false,
    slots: [1, 2].map(id => ({ id, available: true, startsAt: new Date(Date.now() + id * 86400000).toISOString().slice(0, 10) + "T19:00:00+09:00" }))
  } : open ? await loadInterviewSlots() : { slots: [], loadFailed: false };

  return (
    <main className="interview-apply-page">
      <section className="section interview-apply-hero">
        <div className="section-shell">
          <Link href="/interview" className="text-link"><ArrowLeft size={15} /> 인터뷰 안내</Link>
          <div className="interview-apply-heading">
            <div>
              <p className="eyebrow">BOOK AN INTERVIEW · <CohortLabel>{currentMeeting.nextCohort}</CohortLabel></p>
              <h1>인터뷰 예약</h1>
            </div>
          </div>
          {preview ? <p role="status">로컬 미리보기 · 예시 일정이며 실제 예약은 되지 않습니다.</p> : (
            <aside className="interview-deadline" aria-labelledby="interview-deadline-title">
              <h2 id="interview-deadline-title">{currentMeeting.applyLabel}</h2>
              <p>2027년 1월부터 진행합니다. <Link href="/themes/self" className="underline">2기 도서 보기</Link></p>
            </aside>
          )}
          <aside className="interview-apply-note" aria-label="인터뷰 예약 및 변경 안내">
            <p>기존 회원은 인터뷰를 예약하지 않으셔도 돼요.<br /><Link href={member ? invitation : "/login?next=" + encodeURIComponent(invitation)} className="underline">재참여 신청 및 입금 안내 보기</Link></p>
            <h2>1:1 온라인 · {currentMeeting.interview.duration}</h2>
            <p>편한 날짜와 시간을 선택해 주세요.<br />예약 시간과 안내 페이지는 문자로 보내드려요.</p>
            <p className="interview-apply-note__manage"><strong>이미 예약하셨나요?</strong><br />예약 완료 화면이나 문자로 받은<br />‘예약 변경·취소’ 링크로 접속해 주세요.</p>
          </aside>
        </div>
      </section>

      <section className="section section--paper interview-apply-section">
        <div className="section-shell interview-apply-layout">
          {open ? <InterviewApplicationForm preview={preview} member={member} slots={slots} loadFailed={loadFailed} /> : <p className="interview-apply-empty">지금은 모집 기간이 아니어서 예약 가능한 일정이 없습니다.</p>}
        </div>
      </section>
    </main>
  );
}
