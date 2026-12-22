import { notFound } from "next/navigation";
import { WithdrawalForm } from "@/components/WithdrawalForm";

export const metadata = { title: "회원 탈퇴 미리보기" };

export default function PreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <main className="mx-auto max-w-3xl px-6 py-16">
    <h1 className="font-serif text-4xl">회원 탈퇴 미리보기</h1>
    <p className="mt-5 text-sm">비밀번호 확인을 생략한 예시입니다. 신청과 취소는 저장되지 않아요.</p>
    <WithdrawalForm request={null} preview />
  </main>;
}
