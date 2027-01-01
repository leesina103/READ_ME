import { BreadcrumbData } from "@/components/StructuredData";
import { RecruitmentLink } from "@/components/RecruitmentLink";
import { ageNotice } from "@/lib/interview/age";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  Clock3,
  HeartHandshake,
  MessageCircleQuestion,
  Video,
  Wifi
} from "lucide-react";
import { FaqList } from "@/components/FaqList";
import { currentMeeting, instagramUrl } from "@/data/currentMeeting";
import { homeStories } from "@/data/stories";

export const metadata: Metadata = {
  title: "인터뷰 안내",
  description: "READ ME에 참여하기 전 서로의 기대와 대화 방식을 맞춰보는 온라인 인터뷰를 안내합니다.",
  alternates: { canonical: "/interview" }
};

const benefits = [
  [MessageCircleQuestion, "말하다 보면 내가 보여요", "답을 잘 만들기보다 생각을 천천히 꺼내는 동안, 내가 중요하게 여기는 기준이 자연스럽게 드러납니다."],
  [CalendarCheck, "지금 필요한 질문을 발견해요", "요즘 마음에 머무는 고민을 함께 짚어보며, 지금의 나에게 필요한 질문을 발견합니다."],
  [HeartHandshake, "모임의 대화를 먼저 느껴봐요", "서로의 말을 서두르지 않고 듣는 시간을 통해, READ ME가 나누는 대화의 분위기를 먼저 경험합니다."]
] as const;

const [featuredStory] = homeStories;

const questions = [
  {
    question: "최근 읽은 문장 중 오래 마음에 남은 것은 무엇이며, 왜 그런가요?",
    description: "책뿐 아니라 글이나 인터뷰에서 만난 문장도 괜찮습니다."
  },
  {
    question: "제일 나다운 순간은 언제인가요?",
    description: "무언가에 몰두할 때, 누군가와 함께 있을 때, 혼자 보내는 시간 등 편하게 떠오르는 장면을 생각해 주세요."
  },
  {
    question: "요즘 마음을 많이 쓰고 있는 일은 무엇인가요?",
    description: "일이나 관계에 대한 고민, 좋아하는 일이나 새롭게 관심이 생긴 것 등 무엇이든 괜찮습니다."
  }
];

const preparations = [
  [Video, "카메라와 마이크", "표정과 목소리를 나눌 수 있는 환경에서 접속해 주세요."],
  [Wifi, "조용하고 연결이 안정적인 장소", "대화가 끊기지 않도록 조용하고 네트워크 연결이 안정적인 장소를 권합니다."],
  [Clock3, "예약한 시간 확인", "예약 시간 5분 전에 접속 링크를 열어 두세요. 예약한 시각에 시작하니 여유 있게 준비해 주시면 좋아요."]
] as const;

const notices = [
  {
    title: "진행 형태와 시간",
    items: [
      `인터뷰는 온라인 화상 미팅으로 ${currentMeeting.interview.duration} 동안 진행되며, 예약한 시각에 시작합니다.`,
      "별도 연락 없이 5분 이상 접속이 늦어지면 다음 인터뷰 일정에 영향을 줄 수 있어 인터뷰가 취소될 수 있습니다."
    ]
  },
  {
    title: "일정 변경 및 참여 매너",
    items: [
      "인터뷰 시작 전까지 예약 완료 화면이나 문자로 받은 전용 링크에서 일정을 변경·취소할 수 있어요. 링크를 찾기 어렵거나 시작 시간이 지났다면 인스타그램 DM으로 문의해 주세요.",
      "별도 연락 없이 인터뷰에 불참한 경우, 다른 신청자의 기회를 보호하기 위해 불참일로부터 3개월간 READ ME 참여 신청이 제한됩니다.",
      "인터뷰 전에 문자로 예약 시간과 접속 링크를 다시 안내합니다.",
      `인터뷰 결과는 운영진 논의 후 ${currentMeeting.interview.resultTiming} 안으로 문자로 안내합니다.`
    ]
  }
] as const;

const membershipBenefits = [
  ["질문에서 시작하는 깊은 대화", "같은 책을 읽고도 서로 다르게 느낀 지점과 삶의 경험을 나눕니다."],
  [`오프라인과 온라인으로 이어지는 ${currentMeeting.schedule.duration}`, "2주에 한 권씩, 오프라인 대화와 온라인 실천·기록을 네 번 반복합니다."],
  ["나의 생각을 발견하고 넓히는 시간", "타인의 관점을 만나며 내 생각을 자신의 언어로 정리하고, 일상에 작은 변화를 만들어갑니다."]
] as const;

const faqs = [
  {
    question: "인터뷰는 왜 하나요? 책을 많이 읽어야 하나요?",
    answer: "책을 많이 읽지 않아도 괜찮아요. 어떤 독서모임을 기대하는지, 다른 사람들과 어떻게 대화하고 싶은지 이야기하며 READ ME의 진행 방식이 잘 맞을지 함께 살펴봐요."
  },
  {
    question: "인터뷰는 어떻게 진행되나요? 준비할 게 있나요?",
    answer: `온라인 화상으로 ${currentMeeting.interview.duration} 동안 진행해요. 따로 준비할 자료는 없어요. 이 페이지에 소개된 인터뷰 질문 세 가지를 가볍게 생각해 보세요. 조용한 곳에서 카메라와 마이크를 확인하고 예약 5분 전에 접속 링크를 열어 주세요.`
  },
  {
    question: "긴장해서 말을 잘 못하면 어떡하나요?",
    answer: "운영진이 질문을 천천히 건넬게요. 잠시 생각한 뒤 답해도 괜찮고, 답하기 어려운 질문은 건너뛸 수 있어요."
  },
  {
    question: "예약한 인터뷰를 변경하거나 취소하려면 어떻게 하나요?",
    answer: "인터뷰 시작 전까지 예약 완료 화면이나 문자로 받은 전용 링크에서 변경하거나 취소할 수 있어요. 링크를 못 찾거나 시작 시각이 지났다면 인스타그램 DM으로 문의해 주세요.",
    href: instagramUrl,
    linkLabel: "READ ME 인스타그램"
  },
  {
    question: "인터뷰 결과는 언제 오나요? 예약하면 참여가 확정되나요?",
    answer: `인터뷰 후 ${currentMeeting.interview.resultTiming} 안에 문자로 결과를 알려드려요. 인터뷰를 예약한 단계에서는 모임 참여가 확정되지 않아요. 참여 절차와 일정 선택 방법은 모집 안내에서 확인해 주세요.`,
    href: "/meeting#faq",
    linkLabel: "모집 안내 보기"
  }
];

export default function InterviewPage() {
  return (
    <main>
      <BreadcrumbData items={[["/interview", "인터뷰 안내"]]} />
      <section className="interview-hero">
        <div className="section-shell interview-hero__grid">
          <div>
            <p className="eyebrow">READ ME · 2기 사전 인터뷰</p>
            <h1>서로를 고르는 대신,<br /><span>대화를 준비합니다.</span></h1>
            <p className="interview-hero__lead">READ ME 인터뷰는 잘 준비된 답을 확인하는 자리가 아닙니다.<br />함께 읽고 말하는 방식이 서로에게 편안할지 알아보는 짧은 사전 대화입니다.</p>
            <p className="mt-4 text-sm font-semibold">{ageNotice}</p>
            <div className="button-row">
              <RecruitmentLink className="button button--primary" />
            </div>
          </div>
          <aside className="interview-brief" aria-label="인터뷰 기본 안내">
            <p>INTERVIEW NOTE</p>
            <MessageCircleQuestion size={34} aria-hidden="true" />
            <blockquote>“어떤 답을 하는지보다,<br />어떻게 듣고 생각하는지 궁금해요.”</blockquote>
            <span>READ ME 운영진과 나누는 1:1 온라인 대화</span>
          </aside>
        </div>
      </section>

      <section className="proof-strip" aria-label="인터뷰 요약">
        <div className="section-shell proof-strip__inner">
          <article><strong className="proof-strip__ratio">1:1</strong><span>운영진과 대화</span><small>여럿 앞에서 소개하지 않아요</small></article>
          <article><strong className="proof-strip__duration">{currentMeeting.interview.duration}</strong><span>예상 소요 시간</span><small>충분히 생각하며 이야기해요</small></article>
          <article><strong className="proof-strip__online">ONLINE</strong><span>화상 미팅</span><small>확정 링크는 개별 안내해요</small></article>
        </div>
        <p className="section-shell proof-strip__note">READ ME는 {currentMeeting.schedule.groupSize}이 함께하는 유료 모임입니다.<br />처음 참여하시는 분은 인터뷰를 예약해 주세요. 회비는 인터뷰 후 안내합니다.</p>
      </section>

      <section className="section section--paper interview-purpose">
        <div className="section-shell">
          <div>
            <p className="eyebrow">WHY WE MEET</p>
            <h2 className="interview-section-title">짧은 대화가 남기는 것</h2>
            <p className="interview-section-copy">천천히 말하고 듣는 동안, 지금의 나와 앞으로 나누고 싶은 대화가 조금 더 또렷해집니다.</p>
          </div>
          <div className="step-grid">{benefits.map(([Icon, title, text], index) => <article key={title} className="step-card"><span>{String(index + 1).padStart(2, "0")}</span><Icon className="interview-card-icon" size={24} aria-hidden="true"/><h3>{title}</h3><p>{text}</p></article>)}</div>
        </div>
      </section>

      <section id="questions" className="section">
        <div className="section-shell">
          <p className="eyebrow">A FEW QUESTIONS</p>
          <h2 className="interview-section-title">이야기 나누기 전, 가볍게 떠올려볼 질문</h2>
          <p className="interview-section-copy">미리 답을 정리하거나 외울 필요는 없습니다.<br />인터뷰 전에 지금의 생각만 가볍게 떠올려보세요.</p>
          <div className="interview-question-grid">{questions.map(({ question, description }, index) => <article key={question}><span>Q{index + 1}</span><p>{question}</p><small>{description}</small></article>)}</div>
        </div>
      </section>

      <section className="section section--paper">
        <div className="section-shell">
          <p className="eyebrow">BEFORE THE CALL</p>
          <h2 className="interview-section-title">편안한 대화를 위한 준비</h2>
          <div className="interview-preparation-grid">{preparations.map(([Icon, title, text]) => <article key={title}><Icon size={23} aria-hidden="true"/><div><h3>{title}</h3><p>{text}</p></div></article>)}</div>
        </div>
      </section>

      <section className="section interview-notice-section">
        <div className="section-shell">
          <p className="eyebrow">INTERVIEW NOTICE</p>
          <h2 className="interview-section-title">인터뷰 주의사항</h2>
          <p className="interview-section-copy">모두의 시간을 존중하며 편안하게 대화할 수 있도록 아래 내용을 확인해 주세요.</p>
          <div className="interview-notice-grid">
            {notices.map(({ title, items }) => (
              <article key={title}>
                <h3>{title}</h3>
                <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--paper interview-membership">
        <div className="section-shell">
          <p className="eyebrow">READ ME JOURNEY</p>
          <h2 className="interview-section-title">인터뷰를 지나,<br />함께 읽게 된다면</h2>
          <p className="interview-section-copy">READ ME 회원이 된 뒤에는 책과 질문, 사람을 따라가는 {currentMeeting.schedule.duration}의 시간이 기다리고 있습니다.</p>
          <div className="step-grid">
            {membershipBenefits.map(([title, text], index) => (
              <article key={title} className="step-card">
                <span>{String(index + 1).padStart(2, "0")}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
          <div className="button-row">
            <Link href="/meeting#program-guide" className="button button--primary">모임 진행 방식 자세히 보기 <ArrowRight size={15}/></Link>
          </div>
        </div>
      </section>

      <section className="section interview-story-section">
        <div className="section-shell interview-story">
          <p className="eyebrow">STORY</p>
          <blockquote>“{featuredStory.quote}”</blockquote>
          <p className="interview-story__source">{featuredStory.name} · {featuredStory.source}</p>
          <Link href="/story" className="text-link">전체 이야기 보기 <ArrowRight size={14} /></Link>
        </div>
      </section>

      <section className="section faq-section">
        <div className="section-shell faq-layout">
          <div><p className="eyebrow">FAQ</p><h2>인터뷰 전에<br />궁금한 것들</h2><p>정답을 준비하지 않아도 괜찮습니다.<br />궁금한 점이 남으면 인스타그램 DM으로 편하게 알려주세요.</p><a href="#contact" className="text-link">문의하기 <ArrowRight size={14}/></a></div>
          <FaqList items={faqs} />
        </div>
      </section>

      <section className="section cta-section">
        <div className="section-shell"><div className="cta-card"><HeartHandshake size={34}/><p className="eyebrow">READY TO TALK?</p><h2>한 권의 책보다 먼저,<br />서로의 태도를 만나요.</h2><p>{currentMeeting.newsMessage}</p><div className="cta-actions"><RecruitmentLink className="button button--light" /><Link href="/themes/self" className="button button--outline-light">2기 도서 보기</Link></div></div></div>
      </section>
    </main>
  );
}
