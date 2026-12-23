import { notFound } from "next/navigation";
import { NotificationBell } from "@/components/NotificationBell";

export const metadata = { title: "회원 알림 미리보기", robots: { index: false, follow: false } };

export default async function Preview({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { view } = await searchParams;
  const examples = [
    ["2회차 장소 변경", "1월 9일 14:00 · 새봄서점 · 서울시 예시로 12"],
    ["[공지] 모임 준비물 안내", "이번 모임에는 책과 필기구를 가져와 주세요."],
    ["여름님이 인생책을 소개했어요", "『데미안』 · 다시 읽고 싶었던 한 문장"],
    ["새 소모임이 열렸어요", "토요일 오후, 함께 걷는 서점 산책"],
    ["1회차 실천 기록이 열렸어요", "모임에서 나눈 이야기를 일상에서 어떻게 실천했나요?"],
    ["내일 독서모임이 있어요", "토요일 · 1월 9일 14:00 · 새봄서점 · 서울시 예시로 12"]
  ].map(([title,detail],i) => ({
    item: "sample-" + i, title, detail, href: i === 1 ? null : "#",
    posted_at: new Date(Date.UTC(2027,0,8,4-i)).toISOString(), seen: i >= 2
  }));
  return <main className="section section-shell">
    <h1 className="text-2xl font-semibold">회원 알림 미리보기</h1>
    <p className="my-4">종을 누르면 예시 알림창이 다시 열려요. 실제 푸시는 발송되지 않아요.</p>
    <NotificationBell examples={examples} settings={view === "settings"} previewGuide={view === "guide"} />
  </main>;
}
