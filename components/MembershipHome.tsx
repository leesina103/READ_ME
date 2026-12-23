import Link from "next/link";
import { ArrowRight, BookOpenText, CalendarHeart, Gift, MessagesSquare, UsersRound } from "lucide-react";
import { TalkReminders } from "@/components/TalkReminders";
import type { TalkSchedule } from "@/lib/membership/talkDeadlines";

export function MembershipHome({ member, transition, schedule, currentCohortEnded }: {
  member: { displayName: string; cohort: string | null; cohortNumber: number | null };
  transition: { source_cohort: string; target_cohort: string; failed: boolean } | null;
  schedule: TalkSchedule[];
  currentCohortEnded: boolean;
}) {
  const talkHref = member.cohortNumber ? "/membership/talk" : "/membership";
  const sections = [
    { href: talkHref, icon: MessagesSquare, eyebrow: "ONLINE TALK", title: "온라인 대화", description: `${member.cohort ?? "참여 기수"}의 질문에 답하고 같은 기수 멤버의 생각을 만나보세요.` },
    { href: "/membership/guides", icon: UsersRound, eyebrow: "GUIDES", title: "가이드 소개", description: "책과 질문으로 만남을 이어가는 가이드들을 만나보세요." },
    { href: "/membership/community", icon: BookOpenText, eyebrow: "COMMUNITY", title: "책과 글 나눔", description: "인생책을 소개하고 직접 쓴 글을 멤버들과 나눠보세요." },
    { href: "/membership/members", icon: UsersRound, eyebrow: "MEMBERS", title: "멤버 소개", description: "같은 기수 동료들이 남긴 소개와 인사를 읽어보세요." },
    { href: "/membership/activities", icon: CalendarHeart, eyebrow: "ACTIVITIES", title: "모임과 활동", description: "북토의와 산책, 영화, 전시 같은 소모임을 함께해요." }
  ];
  if (member.cohortNumber === 1) {
    sections.push({ href: "/membership/events/zelok", icon: Gift, eyebrow: "EVENT", title: "젤록 독서 기록 이벤트", description: "1기에서 함께 읽는 네 권이 대상이에요. 책 한 권당 5,000원을 드려요." });
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-8 sm:py-16 md:py-24">
      <p className="eyebrow">READ ME MEMBERSHIP</p>
      <h1 className="mt-5 font-serif text-4xl font-medium tracking-[-0.04em] sm:text-5xl">함께 읽은 다음의 이야기</h1>
      <p className="mt-5 max-w-2xl leading-8 text-[var(--muted)]">{member.displayName}님, 기수의 대화부터 멤버들이 만드는 새로운 만남까지 이곳에서 이어가세요.</p>
      {transition && <p className="mt-5 rounded-2xl bg-[var(--sand)] p-4 text-sm leading-6">
        {transition.target_cohort} 참여가 확정됐어요. {transition.failed ? "기수 전환이 지연되고 있어요. 운영자에게 문의해 주세요." : `${transition.source_cohort} 종료 후 기존 계정으로 자동 전환됩니다.`}
      </p>}
      {member.cohortNumber && <TalkReminders schedule={schedule} cohortNumber={member.cohortNumber} ended={currentCohortEnded} />}
      <div className="mt-6 grid gap-5 sm:mt-10 sm:grid-cols-2">
        {sections.map(({ href, icon: Icon, eyebrow, title, description }) => (
          <Link key={href} href={href} className="group rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-7 transition-transform hover:-translate-y-1">
            <Icon className="text-[var(--forest)]" size={26} />
            <p className="mt-8 text-xs font-bold tracking-[.14em] text-[var(--forest)]">{eyebrow}</p>
            <h2 className="mt-3 text-xl font-semibold">{title}</h2>
            <p className="membership-card-description mt-3 text-sm leading-7 text-[var(--muted)]">{description}</p>
            <span className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-[var(--forest)]">{href === "/membership/events/zelok" ? "참여 방법과 예시 글 보기" : "들어가기"} <ArrowRight size={15} /></span>
          </Link>
        ))}
      </div>
    </main>
  );
}
