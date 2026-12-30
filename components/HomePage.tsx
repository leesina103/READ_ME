import { RecruitmentLink } from "@/components/RecruitmentLink";
import Link from "next/link";
import { ArrowRight, CalendarDays, Check, Clock3, HeartHandshake, MessageCircle, NotebookPen, Repeat, UsersRound } from "lucide-react";
import { AfterSeasonCarousel } from "@/components/AfterSeasonCarousel";
import { MeetRemi } from "@/components/MeetRemi";
import { HomeValues } from "@/components/HomeValues";
import { SectionTitle } from "@/components/SectionTitle";
import { StoryCarousel } from "@/components/StoryCarousel";
import { TalkRoomPreview } from "@/components/TalkRoomPreview";
import { currentMeeting, recruitmentTheme } from "@/data/currentMeeting";
import { recruitmentSchedule } from "@/lib/membership/recruitmentSchedule";
import { recruitmentOpen } from "@/lib/supabase/header-state";
import { coreDifferences } from "@/data/differences";
import { MultilineText } from "@/components/MultilineText";
import { FaqList } from "@/components/FaqList";
import { storyClosing, storySourceNote } from "@/data/stories";

const meetingFacts = [
  { icon: CalendarDays, value: currentMeeting.schedule.duration, label: "한 기수" },
  { icon: Repeat, value: currentMeeting.schedule.cadence, label: "진행 주기" },
  { icon: Clock3, value: currentMeeting.schedule.sessionDuration, label: "오프라인 회차별" },
  { icon: UsersRound, value: currentMeeting.schedule.groupSize, label: "한 그룹 · 소규모" }
];

const people = [
  "자신의 생각을 더 깊게 들여다보고 싶은 사람",
  "다른 사람의 생각과 삶이 궁금한 사람",
  "나와 다른 생각도 존중하며 들을 수 있는 사람",
  "반복되는 일상에 새로운 질문과 만남이 필요한 사람",
  "자신의 삶을 조금 더 잘 살아보고 싶은 사람"
];

const faqs = [
  {
    question: "READ ME에서는 책을 읽고 어떤 이야기를 나누나요?",
    answer: "책 속 질문에 각자의 경험을 떠올려 답해요. 예를 들어 “나는 왜 남의 시선을 의식하는가?”라는 질문에서 시작해, 다른 사람의 시선 때문에 내 선택이 달라졌던 순간을 이야기할 수 있어요. 모임이 끝나면 대화에서 얻은 생각을 일상에서 실천하고 기록해요."
  },
  {
    question: "독서모임이 처음인데 괜찮나요?",
    answer: "네, 처음이어도 괜찮아요. 모임 전에 함께 나눌 질문을 미리 받아볼 수 있어요. 다른 분들의 이야기를 듣다가 떠오르는 생각을 천천히 들려주세요."
  },
  {
    question: "혼자 참여해도 괜찮나요?",
    answer: `네, 함께 신청할 지인이 없어도 돼요. 한 그룹에 ${currentMeeting.schedule.groupSize}이 모여 ${currentMeeting.schedule.duration} 동안 같은 멤버들과 ${currentMeeting.schedule.cadence}로 만나며 서로 알아가요.`
  },
  {
    question: "책을 다 못 읽어도 참여할 수 있나요?",
    answer: "네, 참여할 수 있어요. 함께 이야기할 수 있도록 되도록 끝까지 읽어 주세요. 다 읽기 어려운 주에는 사전 질문을 보고, 읽은 부분에서 떠오른 생각이나 경험을 정리해 오세요."
  }
];

const detailLinks = [
  { href: "/about", eyebrow: "ABOUT", title: "READ ME는 어떤 곳인가요?", text: "READ ME가 시작된 이유와 중요하게 생각하는 가치를 소개합니다.", icon: HeartHandshake },
  { href: "/meeting", eyebrow: "MEETING", title: `${currentMeeting.nextCohort}는 어떻게 진행되나요?`, text: `${currentMeeting.schedule.duration} 동안의 진행 방식과 회차별 주제를 확인합니다.`, icon: CalendarDays },
  { href: `/themes/${recruitmentTheme.slug}`, eyebrow: "NEXT THEME", title: "어떤 책과 질문을 만나나요?", text: `${currentMeeting.nextCohort} ‘${recruitmentTheme.name}’ 주제에 담긴 네 번의 질문을 자세히 살펴봅니다.`, icon: MessageCircle },
  { href: "/themes#themes", eyebrow: "ALL THEMES", title: "다른 주제들도 보고 싶어요", text: "READ ME가 앞으로 함께 읽고 이야기할 주제를 둘러봅니다.", icon: Repeat },
];

export async function HomePage({ preview }: { preview?: string }) {
  const [recruiting, schedule] = await Promise.all([recruitmentOpen(), recruitmentSchedule(preview)]);
  return (
    <main>
      <section className="hero section-shell">
        <div className="hero__copy">
          <p className="eyebrow">READ ME · BOOK COMMUNITY</p>
          <h1>Read Books.<br /><em>Read Yourself.</em></h1>
          <p className="hero__lead">책을 통해 나를 읽고,<br />결이 맞는 사람을 만나고,<br />삶의 방향을 찾아가는 독서 커뮤니티.</p>
          <div className="button-row hero__actions">
            <Link href="/meeting" className="button button--primary">{currentMeeting.meetingLabel} <ArrowRight size={16} /></Link>
            <RecruitmentLink className="button button--ghost" arrow={false} />
          </div>
          <Link href="/interview" className="text-link hero__interview-link">인터뷰가 궁금하다면? 인터뷰 안내 보기 <ArrowRight size={15} /></Link>
        </div>
        <blockquote className="hero__quote">“나를 읽다.<br />서로를 읽다.<br />삶을 읽다.”</blockquote>
      </section>

      <HomeValues />

      <section className="section meeting-format-section"><div className="section-shell">
        <SectionTitle eyebrow="HOW IT WORKS" title={<>{currentMeeting.schedule.duration} 동안,<br />함께 깊게 읽습니다.</>} />
        <div className="meeting-overview">
          <div className="meeting-facts">{meetingFacts.map(({ icon: Icon, ...fact }) => <article key={fact.label}><Icon size={20} strokeWidth={1.5} /><strong>{Icon === Clock3 ? schedule.duration : fact.value}</strong><span>{fact.label}</span></article>)}</div>
          <div className="meeting-rhythm">
            <div className="meeting-rhythm__step"><span>1주차 · INPUT</span><strong>오프라인 토의</strong><p>책과 질문으로 깊게 대화합니다.</p></div>
            <ArrowRight className="meeting-rhythm__arrow" size={22} aria-hidden="true" />
            <div className="meeting-rhythm__step"><span>2주차 · OUTPUT</span><strong>온라인 실천과 기록</strong><p>대화에서 얻은 생각을 삶에 가져와 적용하고 기록합니다.</p></div>
            <div className="meeting-rhythm__repeat"><Repeat size={17} aria-hidden="true" /><strong>이 흐름을 4번 반복</strong></div>
          </div>
        </div>
        <div className="participation-flow"><strong>참여 흐름</strong><p>책 읽기 <ArrowRight size={15} /> 사전 질문 <ArrowRight size={15} /> 오프라인 대화 <ArrowRight size={15} /> 기록 <ArrowRight size={15} /> 온라인 세션</p></div>
        <div className="home-talk-preview"><div><div className="home-talk-preview__label"><p className="eyebrow">READ ME TALK ROOM</p><span>사전 질문 예시</span></div><h3>대화에서 얻은 생각을<br />온라인에서 이어갑니다.</h3><p>책을 읽으며 떠오른 생각을 먼저 적고, 함께 나눈 대화를 삶에 적용해 기록합니다.</p></div><TalkRoomPreview /></div>
        <article className="season-current" id="recruitment">
          <div className="season-current__label"><p className="eyebrow">NEXT SEASON</p>{recruiting && <span className="season-current__badge">{currentMeeting.recruitingLabel}</span>}</div>
          <h3>{currentMeeting.nextCohort} — {recruitmentTheme.name}, {recruitmentTheme.subtitle}</h3>
          <div className="mt-4 space-y-1 leading-7 [overflow-wrap:anywhere]">
            {schedule.sample && <p className="font-semibold">미리보기 · 아래 일정과 지역은 예시입니다.</p>}
            <p className="font-semibold">{schedule.start}</p>
            {schedule.lines.map(line => <p key={line}>{line}</p>)}
          </div>
          <ol className="season-current__questions">{recruitmentTheme.sessions.map((session, index) => <li key={session.title}><span className="season-current__num">{String(index + 1).padStart(2, "0")}</span><span className="season-current__topic">{session.title}</span><span className="season-current__q">{session.question}</span><span className="season-current__book"><strong>『{session.book}』</strong><small>{session.author}</small></span></li>)}</ol>
          <div className="season-current__actions"><Link href={`/themes/${recruitmentTheme.slug}`} className="button button--primary">‘{recruitmentTheme.name}’ 주제 자세히 보기 <ArrowRight size={15} /></Link><Link href={schedule.sample ? "/meeting?preview=schedule" : "/meeting"} className="button button--ghost">{currentMeeting.nextCohort} 상세 안내 보기</Link></div>
          <p className="season-current__next">READ ME는 매 기수 새로운 주제와 질문으로 진행합니다.</p>
          <Link href="/themes#themes" className="button button--ghost season-current__themes">전체 주제 보기 <ArrowRight size={15} /></Link>
        </article>
      </div></section>

      <section className="section section--paper intro-remi-section"><div className="section-shell"><MeetRemi priority /></div></section>

      <section className="section why-section"><div className="section-shell why-layout">
        <div className="why-section__intro">
          <p className="eyebrow">WHY READ ME</p>
          <h2>READ ME가<br />다르게 생각하는 것</h2>
          <p className="why-section__origin">독서모임을 3년간 직접 해보며, 깊은 대화를 위해 필요한 3가지를 남겼습니다.</p>
        </div>
        <div className="why-section__details">
          <div className="difference-list">{coreDifferences.map((item, index) => <article key={item.title}><span>{String(index + 1).padStart(2, "0")}</span><div><small>{item.keyword}</small><h3>{item.title}</h3><MultilineText lines={item.lines} /></div></article>)}</div>
          <Link href="/about" className="button button--ghost why-section__link">READ ME의 전체 이야기 보기 <ArrowRight size={15} /></Link>
        </div>
      </div></section>

      <section id="after-season" className="section connection-section"><div className="section-shell"><div className="season-guide"><p className="eyebrow">AFTER THE SEASON</p><h2>한 기수가 끝나도,<br />관계까지 끝나지는 않도록.</h2></div><AfterSeasonCarousel /></div></section>

      <section className="section people-section"><div className="section-shell people-layout"><div><p className="eyebrow">RECOMMENDED FOR</p><h2>이런 사람에게<br />READ ME를 추천해요.</h2><blockquote>정답을 가진 사람보다,<br />질문을 가진 사람을 위한 모임입니다.</blockquote></div><ul>{people.map((person) => <li key={person}><Check size={17} /> {person}</li>)}</ul></div></section>

      <section className="section story-section"><div className="section-shell"><SectionTitle eyebrow="STORY" title="독서모임을 해보고 느낀 것" description={storySourceNote} /><StoryCarousel /><p className="story-closing">{storyClosing}</p><Link href="/story" className="button button--ghost story-link">전체 이야기 보기 <ArrowRight size={16} /></Link></div></section>

      <section className="section detail-links-section"><div className="section-shell"><SectionTitle eyebrow="EXPLORE READ ME" title="궁금한 이야기부터 살펴보세요." /><div className="detail-link-grid">{detailLinks.map(({ icon: Icon, ...item }) => <Link key={item.href} href={item.href}><Icon size={22} strokeWidth={1.5} /><small>{item.eyebrow}</small><h3>{item.title}</h3><p>{item.text}</p><span>자세히 보기 <ArrowRight size={14} /></span></Link>)}</div></div></section>

      <section className="section faq-section"><div className="section-shell faq-layout"><div><p className="eyebrow">FAQ</p><h2>참여하기 전에<br />궁금한 것들</h2><p>처음이라도 편안하게 시작할 수 있도록 자주 묻는 내용을 정리했습니다.</p><Link href="/meeting#faq" className="text-link">인원·일정·온라인 진행 안내 보기 <ArrowRight size={14} /></Link></div><FaqList items={faqs} /></div></section>

      <section className="section cta-section"><div className="section-shell cta-card cta-card--compact-title"><NotebookPen size={30} strokeWidth={1.4}/><p className="eyebrow">AN INVITATION</p><h2>삶의 답은 내가 찾지만,<br />그 과정을 혼자 걸을 필요는 없으니까.</h2><p>{recruiting ? <>READ ME와 함께하는 첫걸음,<br />편안한 인터뷰로 시작해요.</> : currentMeeting.newsMessage}</p><div className="cta-actions"><RecruitmentLink className="button button--light" /><Link href="/themes/self" className="button button--outline-light">2기 도서 보기</Link></div></div></section>
    </main>
  );
}
