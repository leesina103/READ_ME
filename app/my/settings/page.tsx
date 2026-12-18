import type { Metadata } from "next";
import { WithdrawalForm } from "@/components/WithdrawalForm";
import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { redirect } from "next/navigation";
import { PasswordChangeForm } from "@/components/PasswordChangeForm";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "계정 설정",
  robots: { index: false, follow: false }
};

export default async function SettingsPage() {
  if (!isSupabaseConfigured()) redirect("/my");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/my/settings");

  const { data: profile } = await supabase.from("profiles").select("onboarding_completed_at").eq("id", user.id).maybeSingle();
  if (profile && !profile.onboarding_completed_at) redirect("/onboarding");

  const withdrawal = user.app_metadata?.role === "admin" ? null : await supabase.rpc("my_withdrawal");
  return (
    <main className="mx-auto max-w-3xl px-6 py-16 md:py-24">
      <Link href="/my" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--muted)]"><ArrowLeft size={16} /> 나의 서재로</Link>
      <p className="eyebrow mt-8">ACCOUNT SETTINGS</p>
      <h1 className="mt-5 font-serif text-4xl font-medium tracking-[-0.04em] sm:text-5xl">계정 설정</h1>
      <section className="mt-10 rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-7 md:p-8">
        <div className="flex items-start gap-4"><LockKeyhole className="mt-1 shrink-0 text-[var(--forest)]" /><div><h2 className="text-xl font-semibold">비밀번호 변경</h2></div></div>
        <PasswordChangeForm />
      </section>
      {withdrawal && <WithdrawalForm request={withdrawal.data} unavailable={!!withdrawal.error} />}
    </main>
  );
}
