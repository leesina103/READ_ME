"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { themes } from "@/data/themes";
import { productionSite, legacySite } from "@/lib/siteUrl";

const id = "G-QTJ57HZ377";
const preference = "readme.visitAnalytics";
const paths = new Set(["/", "/about", "/meeting", "/interview", "/interview/apply", "/story", "/themes",
  ...themes.map(theme => "/themes/" + theme.slug)]);

const aiSites = new Map([
  ["chatgpt.com", "chatgpt"], ["chat.openai.com", "chatgpt"], ["claude.ai", "claude"],
  ["gemini.google.com", "gemini"], ["perplexity.ai", "perplexity"], ["copilot.microsoft.com", "copilot"]
]);

function campaign() {
  const params = new URLSearchParams(location.search);
  const source = params.get("utm_source")?.toLowerCase().replace(/^www\./, "");
  const medium = params.get("utm_medium")?.toLowerCase();
  const name = params.get("utm_campaign");
  const content = params.get("utm_content");
  const referrer = document.referrer && new URL(document.referrer);
  const ai = source ? aiSites.get(source) ?? [...aiSites.values()].find(value => value === source)
    : referrer && aiSites.get(referrer.hostname.replace(/^www\./, ""));
  const profile = source === "ig" && content === "link_in_bio";
  return {
    page_referrer: referrer && referrer.origin !== productionSite && referrer.origin !== legacySite ? referrer.origin : "",
    ...(ai ? { campaign_source: ai, campaign_medium: "referral" } : {
      ...(source && /^(instagram|everytime|naver|kakao|facebook|threads|zelok|google)$/.test(source) && { campaign_source: source }),
      ...(medium && /^(social|paid_social|organic|referral|email|cpc)$/.test(medium) && { campaign_medium: medium })
    }),
    ...(profile && { campaign_source: "instagram", campaign_content: "bio" }),
    ...(name && /^cohort[0-9]{1,3}$/.test(name) && { campaign_name: name }),
    ...(content && /^(post|reel|story|bio|card)[0-9]{0,4}$/.test(content) && { campaign_content: content })
  };
}

type TagWindow = Window & { trackVisit: (...args: unknown[]) => void };

export function VisitAnalytics() {
  const path = usePathname();
  const [choice, setChoice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const tag = useRef<((...args: unknown[]) => void) | null>(null);
  const enabled = choice === "yes" && paths.has(path);

  useEffect(() => {
    if (location.origin !== productionSite && location.origin !== legacySite) return;
    function read() {
      try { setChoice(localStorage.getItem(preference) || "ask"); }
      catch { setChoice("no"); }
    }
    read();
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // 태그가 입력 폼과 주소 변경을 자동으로 관찰하지 않도록 별도 문서에서 실행한다.
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.title = "방문 통계";
    frame.referrerPolicy = "no-referrer";
    const queue: unknown[][] = [];
    tag.current = (...args) => queue.push(args);
    const settings = { ...campaign(), send_page_view: false, allow_google_signals: false,
      allow_ad_personalization_signals: false, cookie_domain: location.hostname, cookie_prefix: "readme" };
    tag.current("set", settings);
    tag.current("js", new Date());
    tag.current("config", id, settings);
    frame.src = "/visit-frame.html";
    frame.onload = () => {
      if (!frame.isConnected || !frame.contentDocument) return;
      const target = frame.contentWindow as TagWindow;
      if (!target.trackVisit) return;
      tag.current = target.trackVisit;
      for (const command of queue) target.trackVisit(...command);
      const script = target.document.createElement("script");
      script.referrerPolicy = "no-referrer";
      script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
      target.document.head.append(script);
    };
    document.body.append(frame);
    return () => { tag.current = null; frame.remove(); };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || path !== location.pathname) return;
    const event = (name: string) => {
      if (location.pathname === path) tag.current?.("event", name, {
        send_to: id, page_location: location.origin + path, page_title: "READ ME " + path
      });
    };
    event("page_view");
    function click(e: MouseEvent) {
      const link = e.target instanceof Element && e.target.closest("a");
      if (link && link.origin === location.origin && link.pathname === "/interview/apply") event("interview_apply_click");
    }
    function booked() {
      if (path === "/interview/apply") event("generate_lead");
    }
    document.addEventListener("click", click, true);
    window.addEventListener("readme:booked", booked);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener("readme:booked", booked);
    };
  }, [enabled, path]);

  function choose(value: "yes" | "no") {
    setChoice(value);
    setOpen(false);
    try { localStorage.setItem(preference, value); } catch { /* 현재 탭에서만 선택을 유지한다. */ }
    if (value === "no") {
      for (const cookie of document.cookie.split(";")) {
        const key = cookie.trim().split("=")[0];
        if (key.startsWith("readme_ga")) document.cookie = key + "=; Max-Age=0; Path=/; Domain=" + location.hostname;
      }
    }
  }

  if (!choice || (!paths.has(path) && path !== "/privacy")) return null;
  return <>
    <button type="button" className="visit-settings" onClick={() => setOpen(true)}>방문 분석 설정</button>
    {(open || (choice === "ask" && paths.has(path))) &&
      <section className="visit-choice" aria-label="방문 분석 동의">
        <p>공개 페이지 방문과 인터뷰 예약 흐름을 Google Analytics로 분석하기 위해 쿠키를 사용해도 될까요?
          거절해도 예약할 수 있어요. <a href="/privacy#analytics">자세히 보기</a></p>
        <div>
          <button type="button" onClick={() => choose("no")}>거절</button>
          <button type="button" onClick={() => choose("yes")}>동의</button>
        </div>
      </section>}
  </>;
}
