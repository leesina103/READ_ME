import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

const promotions = new Map([
  ["/ig", ["instagram", "bio"]],
  ["/story1", ["instagram", "story1"]],
  ["/et", ["everytime", "post1"]],
  ["/nv", ["naver", "post1"]],
  ["/kakao", ["kakao", "post1"]],
  ["/threads", ["threads", "post1"]],
  ["/fb", ["facebook", "post1"]],
  ["/zelok", ["zelok", "post1"]]
]);

export async function middleware(request: NextRequest) {
  const promotion = promotions.get(request.nextUrl.pathname);
  if (promotion && (request.method === "GET" || request.method === "HEAD")) {
    // 공유 앱에서 추가한 값이나 개인 식별 정보는 전달하지 않는다.
    const [source, content] = promotion;
    const destination = new URL("/meeting", request.url);
    destination.search = new URLSearchParams({
      utm_source: source, utm_medium: "social", utm_campaign: "cohort2", utm_content: content
    }).toString();
    return NextResponse.redirect(destination, 307);
  }
  if (request.nextUrl.pathname === "/robots.txt" || request.nextUrl.pathname === "/sitemap.xml") return NextResponse.next();
  // 외부 후기 알림은 해당 경로에서 Tally 서명으로 인증합니다.
  if (request.nextUrl.pathname === "/api/webhooks/tally-review") return NextResponse.next();
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"
  ]
};
