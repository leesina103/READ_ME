import { notFound } from "next/navigation";
import { DisposalReview } from "@/components/DisposalReview";

export const metadata = { title: "개인정보 관리 미리보기", robots: { index: false, follow: false } };

export default function PreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DisposalReview preview withdrawals={[{
    id: "sample", revision: "demo", requested_at: "2026-12-18T00:00:00Z", email: "sample@example.com",
    full_name: "예시 하늘", post_count: 1, blocked: null,
    posts: [{ title: "오래 기억하고 싶은 문장", content: "같은 책을 읽고도 서로 다른 장면에 머물렀다는 게 기억에 남아요." }],
    applications: [{ name: "예시 하늘", cohort: "1기", suffix: "0000" }]
  }]} overview={{
    rows: [
      { token: "1", kind: "cancelled", name: "예시 가람", suffix: "0001", date: "2026-11-22T09:00:00Z", synced: true },
      { token: "2", kind: "cancelled", name: "예시 나래", suffix: "0002", date: "2026-11-24T10:00:00Z", synced: false },
      { token: "3", kind: "rejected", name: "예시 다온", suffix: "0003", date: "2026-11-29T07:00:00Z", cohort: "1기" },
      { token: "4", kind: "past", name: "예시 라온", suffix: "0004", date: "2026-12-01T07:00:00Z" },
      { token: "5", kind: "absent", name: "예시 마루", suffix: "0005", date: "2026-12-02T07:00:00Z", hold: "2027-03-01T15:00:00Z" }
    ],
    history: [{ disposed_at: "2026-11-18T10:00:00Z", total: 2 }]
  }} />;
}
