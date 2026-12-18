import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { currentMeeting } from "@/data/currentMeeting";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: "회원가입",
  description: "인터뷰를 마친 READ ME 참여자가 가입 신청서의 이름과 이메일로 계정을 만듭니다.",
  alternates: { canonical: "/signup" }
};

export default function SignupPage() {
  return (
    <main className="flex min-h-[calc(100vh-72px)] items-center justify-center px-6 py-16">
      <div className="min-w-0 w-full max-w-md break-keep [overflow-wrap:anywhere] rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-8">
        <p className="eyebrow">JOIN READ ME</p>
        <h1 className="mt-4 text-3xl font-semibold">함께 읽을 준비</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted)]">운영자 승인을 받으셨나요? 가입 신청서에 적은 이름과 이메일로 인증한 뒤 비밀번호를 설정해 주세요.</p>
        <AuthForm mode="signup" configured={isSupabaseConfigured()} />
        <p className="mt-2 text-center text-sm text-[var(--muted)]">아직 인터뷰 전이라면 <Link href={currentMeeting.applyHref} className="font-medium text-[var(--forest)]">{currentMeeting.applyLabel}</Link></p>
        <p className="mt-4 text-center text-sm leading-6"><Link className="inline-block max-w-full text-[var(--muted)] hover:text-[var(--forest)] underline underline-offset-4" href="/privacy#membership" target="_blank" rel="noopener noreferrer">개인정보처리방침 보기<span className="sr-only"> (새 창)</span></Link></p>
      </div>
    </main>
  );
}
