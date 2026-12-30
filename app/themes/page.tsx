import { BreadcrumbData } from "@/components/StructuredData";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { currentMeeting, recruitmentTheme } from "@/data/currentMeeting";
import { recruitmentOpen } from "@/lib/supabase/header-state";
import { themes } from "@/data/themes";

export const metadata: Metadata = {
  title: "주제별 소개",
  description: "READ ME가 기수별로 함께 읽고 대화하는 여섯 가지 삶의 주제를 소개합니다.",
  alternates: { canonical: "/themes" }
};

export default async function ThemesPage() {
  const recruiting = await recruitmentOpen();
  return (
    <main>
      <BreadcrumbData items={[["/themes", "주제별 소개"]]} />
      <section className="themes-hero section-shell">
        <p className="eyebrow">READING LIFE, TOGETHER</p>
        <h1>READ ME<br /><span>6가지 주제</span></h1>
        <p>한 기수는 하나의 주제를 따라갑니다.<br />한 가지 질문만 반복하면 대화도 비슷해집니다.<br />삶은 여러 주제가 맞물려 있기에, 서로 맞닿은 네 개의 질문을 따라가며 회차마다 다른 이야기를 나눕니다.</p>
      </section>

      <section className="section section--paper">
        <div className="section-shell">
          <div className="section-heading-row">
            <div><div className="season-current__label"><p className="eyebrow">NEXT SEASON</p>{recruiting && <span className="season-current__badge">{currentMeeting.recruitingLabel}</span>}</div><h2 className="themes-section-title">2기에서 함께 읽을 주제</h2></div>
          </div>
          <article className="current-theme-card">
            <div><span>{currentMeeting.nextCohort}</span><p>모집 기수</p></div>
            <div><p className="current-theme-card__name">{recruitmentTheme.name}</p><h3>{recruitmentTheme.subtitle}</h3></div>
            <div className="current-theme-card__actions">
              <Link href="/themes/self" className="button button--light">2기 도서 보기 <ArrowRight size={16} /></Link>
              <Link href="/meeting" className="button button--outline-light">{currentMeeting.meetingLabel}</Link>
            </div>
          </article>
        </div>
      </section>

      <section id="themes" className="section themes-index-section">
        <div className="section-shell">
          <div className="section-heading-row">
            <div><p className="eyebrow">SIX THEMES</p><h2 className="themes-section-title">어떤 삶을 읽어볼까요?</h2></div>
          </div>
          <div className="theme-grid">
            {themes.map((theme, index) => (
              <Link key={theme.slug} href={`/themes/${theme.slug}`} className="theme-card">
                <span className="theme-card__num">{String(index + 1).padStart(2, "0")}</span>
                <div className="theme-card__text">
                  <p>{theme.name}{theme.slug === "self" && " · 2기 도서 공개"}</p>
                  <h3>{theme.subtitle}</h3>
                  <small>{theme.summary}</small>
                </div>
                <span className="theme-card__figure">
                  <Image
                    src={`/theme-remi-${theme.slug}.png`}
                    alt=""
                    width={760}
                    height={475}
                    sizes="(max-width: 820px) 92vw, 380px"
                  />
                </span>
                <ArrowRight size={19} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
