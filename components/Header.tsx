"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, ChevronDown, LockKeyhole, Menu, UserRound, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { currentMeeting, recruitmentTheme } from "@/data/currentMeeting";
import { communityCategories, communityCategoryKeys } from "@/data/communityCategories";
import { isInvitationPath } from "@/lib/invitationPath";
import { NotificationBell } from "./NotificationBell";

const publicMenuItems = [
  { href: "/about", label: "READ ME 소개", description: "우리가 책을 읽고 대화하는 방식", live: false },
  { href: "/themes", label: "주제별 소개", description: `${currentMeeting.nextCohort} · ${recruitmentTheme.name}, 여섯 주제의 질문`, live: false },
  { href: "/meeting", label: currentMeeting.meetingTitle, description: "이번 기수 일정과 진행 방식", live: true },
  { href: "/interview", label: "인터뷰 안내", description: "인터뷰 진행 방식과 준비 안내", live: false },
  { href: "/story", label: "독서모임을 해보고 느낀 것", description: "독서모임을 해본 사람들이 느낀 것", live: false }
] as const;

const membershipGroups = [
  {
    label: "책과 글 나눔",
    href: "/membership/community",
    items: communityCategoryKeys.map((key) => ({ label: communityCategories[key].label, href: `/membership/community?tab=${key}` }))
  },
  {
    label: "모임과 활동",
    href: "/membership/activities",
    items: [
      { label: "북토의", href: "/membership/activities?tab=book-club" },
      { label: "소모임", href: "/membership/activities?tab=gatherings" }
    ]
  }
] as const;

type HeaderProps = {
  recruiting: boolean;
  isAuthenticated?: boolean;
  isMember?: boolean;
  recruitment: { label: string; href: string };
  isAdmin?: boolean;
  notificationsLive?: boolean;
  notificationsTest?: boolean;
  accountLabel?: string;
};

type MembershipMenuContentProps = {
  enabled: boolean;
  onNavigate?: () => void;
};

function MembershipMenuContent({ enabled, onNavigate }: MembershipMenuContentProps) {
  return (
    <div className="membership-menu__content">
      <div className="membership-menu__intro">
        <div><small>{enabled ? "MEMBER ONLY" : "회원 전용"}</small><strong>READ ME 멤버십</strong></div>
        {enabled ? <Link href="/membership" onClick={onNavigate}>멤버십 홈 <ArrowRight size={14} /></Link> : <LockKeyhole size={17} aria-hidden="true" />}
      </div>
      <div className="membership-menu__groups">
        {membershipGroups.map((group) => (
          <section key={group.href}>
            {enabled ? <Link className="membership-menu__group-title" href={group.href} onClick={onNavigate}>{group.label}</Link> : <strong className="membership-menu__group-title">{group.label}</strong>}
            <div className="membership-menu__choices">
              {group.items.map((item) => enabled ? (
                <Link key={item.href} href={item.href} onClick={onNavigate}>{item.label}</Link>
              ) : (
                <span key={item.href} aria-disabled="true">{item.label}</span>
              ))}
            </div>
          </section>
        ))}
      </div>
      {!enabled && <p className="membership-menu__locked-note">회원 전용 메뉴입니다.</p>}
    </div>
  );
}

export function Header({ recruiting, recruitment, isAuthenticated = false, isMember = false, isAdmin = false, notificationsLive, notificationsTest, accountLabel = "로그인" }: HeaderProps) {
  const pathname = usePathname();
  const { href: applyHref, label: applyLabel } = recruitment;
  const disabled = !applyHref;
  const accountHref = !isAuthenticated ? "/login" : isAdmin ? "/admin" : "/my";
  const accountAriaLabel = !isAuthenticated ? "로그인" : `${accountLabel} 계정, ${isAdmin ? "운영자 공간" : "나의 서재"}으로 이동`;
  const mainMenuRef = useRef<HTMLDetailsElement>(null);
  const membershipMenuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function closeOnOutsidePress(event: PointerEvent) {
      const menu = membershipMenuRef.current;
      if (menu?.open && !event.composedPath().includes(menu)) menu.open = false;
    }

    document.addEventListener("pointerdown", closeOnOutsidePress, true);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress, true);
  }, []);

  const closeMobileMenu = () => {
    if (mainMenuRef.current) mainMenuRef.current.open = false;
  };

  if (isInvitationPath(pathname)) {
    return <header className="site-header"><div className="site-header__inner"><Link href="/" className="brand-mark" aria-label="READ ME 홈"><span className="brand-mark__icon"><BookOpen size={19} strokeWidth={1.8} /></span><span>READ ME</span></Link></div></header>;
  }

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link href="/" className="brand-mark" aria-label="READ ME 홈"><span className="brand-mark__icon"><BookOpen size={19} strokeWidth={1.8} /></span><span>READ ME</span></Link>

        <nav className="desktop-nav" aria-label="주요 메뉴">
          {publicMenuItems.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
              {recruiting && link.live && <span className="season-current__badge nav-badge">{currentMeeting.recruitingLabel}</span>}
            </Link>
          ))}
          <details ref={membershipMenuRef} className="desktop-membership-menu">
            <summary aria-label="멤버십 하위 메뉴 열기"><span>READ ME 멤버십</span><ChevronDown size={15} aria-hidden="true" /></summary>
            <div className="desktop-membership-menu__panel"><MembershipMenuContent enabled={isMember} /></div>
          </details>
          <span className="nav-divider" aria-hidden="true" />
          {disabled ? <button disabled title="지금은 모집 기간이 아니에요." className="button button--primary header-apply-button opacity-50">{applyLabel}</button> : <Link href={applyHref} className="button button--primary header-apply-button">{applyLabel}</Link>}
          <Link href={accountHref} className="desktop-account-link" aria-label={accountAriaLabel} title={accountLabel}><span>{accountLabel}</span><UserRound size={20} aria-hidden="true" /></Link>
        </nav>

        <details ref={mainMenuRef} name="mobile-header-menu" className="mobile-menu mobile-menu--main">
          <summary aria-label="주요 메뉴 열기"><Menu size={21} /></summary>
          <button type="button" className="mobile-menu__backdrop" aria-label="주요 메뉴 닫기" onClick={closeMobileMenu} />
          <div className="main-menu__panel">
            <div className="main-menu__header"><div><p>EXPLORE READ ME</p><strong>어디부터 둘러볼까요?</strong></div><button type="button" aria-label="주요 메뉴 닫기" onClick={closeMobileMenu}><X size={20} /></button></div>
            <nav aria-label="모바일 주요 메뉴">
              {publicMenuItems.map((item) => (
                <Link key={item.href} href={item.href} data-current={pathname === item.href || pathname.startsWith(`${item.href}/`)} onClick={closeMobileMenu}>
                  <span className="main-menu__copy"><strong>{item.label}{recruiting && item.live && <span className="season-current__badge nav-badge">{currentMeeting.recruitingLabel}</span>}</strong><span>{item.description}</span></span><ArrowRight size={18} aria-hidden="true" />
                </Link>
              ))}
              <details className="main-menu__membership">
                <summary><span className="main-menu__copy"><small>회원 전용</small><strong>READ ME 멤버십</strong><span>책과 글 나눔 · 모임과 활동</span></span><ChevronDown size={18} aria-hidden="true" /></summary>
                <MembershipMenuContent enabled={isMember} onNavigate={closeMobileMenu} />
              </details>
            </nav>
            <div className="main-menu__apply">{disabled ? <><button disabled className="button button--primary opacity-50">{applyLabel}</button><p>지금은 모집 기간이 아니에요.</p></> : <Link href={applyHref} className="button button--primary" onClick={closeMobileMenu}>{applyLabel} <ArrowRight size={16} aria-hidden="true" /></Link>}</div>
            <p className="main-menu__note">멤버십 공간은 회원 전용입니다.</p>
          </div>
        </details>

        {((notificationsLive && isMember) || (notificationsTest && isAdmin)) && <NotificationBell testMode={notificationsTest} />}
        <Link href={accountHref} className="mobile-account-link" aria-label={accountAriaLabel} title={accountLabel}><span>{accountLabel}</span><UserRound size={20} aria-hidden="true" /></Link>
      </div>
    </header>
  );
}
