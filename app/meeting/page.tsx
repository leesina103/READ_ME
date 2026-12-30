import { BreadcrumbData } from "@/components/StructuredData";
import { RecruitmentLink } from "@/components/RecruitmentLink";
import Image from "next/image";
import meetingDesk from "@/public/meeting-desk.webp";
import { bookCovers } from "@/data/bookCovers";
import { CohortLabel } from "@/components/CohortLabel";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProgramGuide } from "@/components/ProgramGuide";
import { FaqList } from "@/components/FaqList";
import { currentMeeting, recruitmentTheme } from "@/data/currentMeeting";
import { recruitmentSchedule } from "@/lib/membership/recruitmentSchedule";
import { recruitmentOpen } from "@/lib/supabase/header-state";

export const metadata: Metadata = {
  title: `독서모임 ${currentMeeting.meetingTitle} · 주제 ‘${recruitmentTheme.name}’`,
  description: `리드미 ${currentMeeting.nextCohort}는 ‘${recruitmentTheme.name}’를 주제로 ${currentMeeting.schedule.duration} 동안 책 네 권을 읽습니다. ${currentMeeting.schedule.groupSize}이 ${currentMeeting.schedule.cadence}로 만나 대화하고 온라인으로 실천 기록을 나눕니다. 선정 도서와 모임 일정, 인터뷰 신청 방법을 확인하세요.`,
  alternates: { canonical: "/meeting" }
};

const meetingFaqs = (sessionDuration: string) => [
  {
    question: "몇 명이 함께하나요? 매번 같은 사람들과 만나나요?",
    answer: `오프라인에서는 ${currentMeeting.schedule.groupSize}이 한 그룹으로 ${currentMeeting.schedule.duration} 동안 같은 멤버들과 만나요. 온라인 토크방에서는 같은 기수의 다른 그룹 멤버들과도 글을 나눌 수 있어요.`
  },
  {
    question: "서울 어디에서, 얼마나 자주 만나나요?",
    answer: `서울에서 ${currentMeeting.schedule.cadence}로 총 ${currentMeeting.schedule.offlineSessions} 만나고, 한 번에 ${sessionDuration}씩 토의해요. 이번 기수의 모임 지역과 요일, 시간은 확정되는 대로 모집 정보에 안내해요.`,
    href: "/meeting#schedule",
    linkLabel: "모임 시간·지역 확인"
  },
  {
    question: "유료 모임인가요? 회비는 언제 알 수 있나요?",
    answer: "네, 유료 모임이에요. 처음 참여하시는 분은 먼저 인터뷰를 예약해 주세요. 인터뷰를 마친 뒤 회비를 안내받고 참여 여부를 결정하시면 돼요.",
    href: "/interview",
    linkLabel: "인터뷰 안내 보기"
  },
  {
    question: "참여할 요일은 언제 고르나요? 매번 신청해야 하나요?",
    answer: "입금 확인 후 받는 가입 신청서에서 원하는 요일과 시간을 선택해요. 운영자가 확인하면 일정이 확정돼요. 한 기수 동안 같은 요일과 시간에 만나므로 매번 신청할 필요는 없어요."
  },
  {
    question: "책은 몇 권 읽고, 모임 전후에는 무엇을 하나요?",
    answer: `${currentMeeting.schedule.duration} 동안 2주에 한 권씩 총 ${currentMeeting.sessions.length}권을 읽어요. 모임 전에는 웹사이트 토크방에 사전 질문에 대한 답을 적어요. 모임 후에는 대화에서 얻은 생각을 일상에서 실천하고, 그 경험을 기록해 서로 읽어요.`,
    href: "/meeting#program-guide",
    linkLabel: "진행 방식 자세히 보기"
  }
];

export default async function MeetingPage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const { preview } = await searchParams;
  const [recruiting, schedule] = await Promise.all([recruitmentOpen(), recruitmentSchedule(preview)]);
  return (
    <main>
      <BreadcrumbData items={[["/meeting", currentMeeting.meetingTitle]]} />
      <section className="meeting-intro meeting-split section-shell">
        <div>
          <p className="meeting-label">READ ME　/　{currentMeeting.nextCohort}{recruiting && ` ${currentMeeting.recruitingLabel}`}　·　이번 기수의 주제: {recruitmentTheme.name}</p>
          <h1>{recruitmentTheme.subtitle}</h1>
          <p>{recruitmentTheme.summary}</p>
          <div className="meeting-actions">
            <RecruitmentLink className="button button--primary" />
            <Link href="/interview" className="inline-flex items-center gap-2">인터뷰 안내 보기 <ArrowRight size={15} /></Link>
          </div>
        </div>
        <figure>
          <Image src={meetingDesk} alt="나무 테이블 위에 놓인 『관계의 언어』 발제문과 이름표" sizes="(max-width: 820px) 88vw, 579px" priority />
          <figcaption>발제문과 이름표</figcaption>
        </figure>
      </section>

      <section className="section section--paper meeting-info">
        <div className="section-shell">
          <p className="eyebrow">{recruiting ? "RECRUITING" : "MEETING"}</p>
          <h2 className="themes-section-title">{recruiting ? "모집 정보" : "모임 정보"}</h2>
          {schedule.sample && <p className="mt-4 font-semibold">미리보기 · 아래 일정과 지역은 예시입니다.</p>}
          <dl className="meeting-recruiting-facts" id="schedule">
            <div>
              <dt>진행 기간</dt>
              <dd>{currentMeeting.schedule.duration} · {schedule.start}</dd>
              <dt className="mt-5">모임 시간 · 지역</dt>
              <dd className="[overflow-wrap:anywhere]">
                {schedule.lines.length ? schedule.lines.map(line => <span className="block" key={line}>{line}</span>) : "일정과 지역은 확정 후 안내해 드려요."}
              </dd>
            </div>
            {currentMeeting.facts.map((fact) => (
              <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.label === "회차별 소요" ? schedule.duration : fact.value}</dd></div>
            ))}
            <div><dt>신규 회원 인터뷰</dt><dd>{currentMeeting.interview.duration}</dd></div>
          </dl>
          <div className="meeting-facts__note break-keep">
            <p>처음 참여하시는 분은 인터뷰를 예약해 주세요. 유료 모임이며, 회비는 인터뷰 후 안내합니다.</p>
            <p>입금 확인 후 받은 가입 신청서에서 참여할 일정을 선택합니다. 운영자 승인으로 모임이 확정되면 기수 동안 같은 요일과 시간에 격주로 만납니다.</p>
            <p>인터뷰는 {currentMeeting.interview.duration} 동안 진행되며, 결과는 {currentMeeting.interview.resultTiming} 안에 개별 안내합니다.</p>
          </div>
        </div>
      </section>

      <section className="section--paper">
        <div className="meeting-books section-shell">
          <p className="meeting-label">{currentMeeting.nextCohort}　/　BOOKS &amp; QUESTIONS</p>
          <h2>네 권의 책으로 만나는 {recruitmentTheme.name}</h2>
          <p className="max-w-[780px]">한 가지 질문만 반복하면 대화도 비슷해집니다.<br />삶은 여러 주제가 맞물려 있기에, 서로 맞닿은 네 개의 질문을 따라가며 회차마다 다른 이야기를 나눕니다.</p>
          <ol className="meeting-shelf">
            {currentMeeting.sessions.map(session => (
              <li key={session.order}>
                <div className="book-week">
                  <strong>{session.order}회차</strong>
                  <small>{session.order * 2 - 1}~{session.order * 2}주차</small>
                </div>
                <div className="book-topic">
                  <h3>{session.title}</h3>
                  <p className="book-question">{session.question}</p>
                  <p className="book-description">{session.description}</p>
                </div>
                <figure>
                  {bookCovers[session.book] && (
                    <Image src={bookCovers[session.book]} alt={`${session.book} 표지`} width={120} height={170} sizes="(max-width: 820px) 64px, 104px" />
                  )}
                  <figcaption>『{session.book}』<small>{session.author}</small></figcaption>
                </figure>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href={`/themes/${recruitmentTheme.slug}`} className="text-link">‘{recruitmentTheme.name}’ 주제와 회차별 질문 자세히 보기 <ArrowRight size={15} /></Link>
            <small>기수마다 주제가 바뀝니다.</small>
          </div>
        </div>
      </section>

      <ProgramGuide />

      <section className="meeting-steps meeting-split section-shell">
        <div>
          <p className="meeting-label">FIRST MEETING</p>
          <h2>처음 만나는 날까지</h2>
          <p>인터뷰부터 첫 오프라인 모임까지, 이렇게 준비해요.</p>
        </div>
        <ol>
          <li><b>01</b>인터뷰로 인사해요<p>{currentMeeting.interview.duration} 동안 서로 기대하는 모임에 대해 이야기해요.</p></li>
          <li><b>02</b>참여할 일정을 골라요<p>회비를 안내받고 입금한 뒤 가입 신청서에서 일정을 선택해요. 운영자가 확인하면 모임이 확정돼요.</p></li>
          <li><b>03</b>함께 읽을 사람들을 만나요<p>멤버들의 소개를 읽고 내 소개도 남겨요.</p></li>
          <li><b>04</b>첫 책을 읽고 대화를 시작해요<p>토크방에 내 답을 적고 다른 멤버들의 답을 읽어요. 첫 모임에서 더 묻고 싶은 이야기도 골라보세요.</p></li>
        </ol>
      </section>

      <section className="meeting-after-section">
        <div className="section-shell">
          <div className="meeting-after-note">
            <p className="eyebrow">AFTER THE SEASON</p>
            <p>기수가 끝난 뒤에도 나의 서재에 기록이 남고, READ ME 파티와 ‘모임과 활동’을 통해 사람과 관계를 이어갑니다.</p>
            <Link href="/#after-season" className="text-link">이어지는 활동 자세히 보기 <ArrowRight size={15} /></Link>
          </div>
        </div>
      </section>

      <section id="faq" className="section faq-section">
        <div className="section-shell faq-layout">
          <div>
            <p className="eyebrow">FAQ</p>
            <h2>참여하기 전에<br />궁금한 것들</h2>
            <p>함께하는 인원부터 모임 일정과 온라인 활동까지, 참여 전에 궁금한 내용을 안내합니다.</p>
          </div>
          <FaqList items={meetingFaqs(schedule.duration)} />
        </div>
      </section>

      <section className="section">
        <div className="section-shell">
          <div className="meeting-cta">
            <div>
              <span>READ ME <CohortLabel>{currentMeeting.nextCohort}</CohortLabel></span>
              <strong>2기에는 ‘나’를 주제로 읽습니다.</strong>
              <p>{currentMeeting.newsMessage}</p>
              <Link href="/themes/self" className="text-link">2기 도서 보기 <ArrowRight size={15} /></Link>
            </div>
            <RecruitmentLink className="button button--primary" />
          </div>
        </div>
      </section>
    </main>
  );
}
