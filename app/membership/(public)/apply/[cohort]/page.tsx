import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { notFound } from "next/navigation";
import { MembershipApplicationForm } from "@/components/MembershipApplicationForm";
import { currentMeeting } from "@/data/currentMeeting";
import { cohortNumberFromName } from "@/data/seasonWeeks";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { MembershipGroupOption } from "@/lib/membership/groupSelection";

const currentCohortNumber = cohortNumberFromName(currentMeeting.cohort);

type MembershipApplyPageProps = { params: Promise<{ cohort: string }>; searchParams: Promise<{ preview?: string }> };

function parseCohortNumber(value: string) {
  return /^\d+$/.test(value) ? Number(value) : null;
}

export async function generateMetadata({ params }: MembershipApplyPageProps): Promise<Metadata> {
  const cohortNumber = parseCohortNumber((await params).cohort);
  if (cohortNumber === null) return {};
  return { title: `${cohortNumber}기 가입 신청`, description: `READ ME ${cohortNumber}기 가입 승인을 위한 신청서를 작성합니다.` };
}

export default async function MembershipApplyPage({ params, searchParams }: MembershipApplyPageProps) {
  const preview = process.env.NODE_ENV === "development" && (await searchParams).preview === "1";
  const cohortNumber = parseCohortNumber((await params).cohort);
  if (currentCohortNumber === null || cohortNumber === null || cohortNumber < 1 || cohortNumber > currentCohortNumber + 1) notFound();

  const cohort = `${cohortNumber}기`;
  const closed = cohortNumber < currentCohortNumber;
  const open = preview || (!closed && currentMeeting.membershipApplicationsOpen);
  const configured = isSupabaseConfigured();
  const supabase = !preview && open && configured ? await createClient() : null;
  const email = supabase ? (await supabase.auth.getUser()).data.user?.email : undefined;
  const groupResult = preview ? {
    error: null,
    data: [{
      id: "preview", host_name: "리미", host_style: "", venue: "", duration_minutes: 180,
      meetings: [1, 3, 5, 7].map(week_number => ({
        week_number, starts_at: new Date(Date.now() + week_number * 7 * 86400000).toISOString().slice(0, 10) + "T15:00:00+09:00"
      }))
    }]
  } : supabase
    ? await supabase.rpc("membership_group_options", { p_cohort: cohort })
    : { data: [], error: null };
  if (cohortNumber > currentCohortNumber && !groupResult.error && !groupResult.data?.length) notFound();

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-16 md:py-24">
      <Link href="/meeting" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--muted)]"><ArrowLeft size={16} /> 현재 모임으로 돌아가기</Link>
      <section className="mt-8 rounded-[32px] border border-[var(--line)] bg-[var(--paper)] p-7 sm:p-10 md:p-12">
        <p className="eyebrow">MEMBERSHIP APPLICATION</p>
        <h1 className="mt-5 font-serif text-4xl font-medium leading-[1.15] tracking-[-0.04em] sm:text-5xl">함께 읽기 위한<br />{cohort} 가입 신청</h1>
        {preview && <p role="status" className="mt-4">로컬 미리보기 · 예시 모임이며 실제 신청은 되지 않습니다.</p>}
        {open && !preview && (!configured || groupResult.error) ? (
          <p role="alert" className="mt-6">모임 정보를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.</p>
        ) : open && !groupResult.data?.length ? (
          <p className="mt-6">현재 신청할 수 있는 모임이 없습니다. 운영자의 다음 안내를 기다려 주세요.</p>
        ) : open ? (
          <>
            <p className="mt-6 max-w-xl text-base leading-8 text-[var(--muted)]">기존 회원은 인터뷰 없이 이 신청서만 작성해 주세요. 기존 계정과 같은 이메일을 사용하면 다시 가입할 필요가 없어요.<br />처음 참여하는 분은 인터뷰를 마친 뒤 작성하고, 승인 후 같은 이름과 이메일로 회원가입해 주세요.</p>
            <div className="mt-7 flex items-start gap-3 rounded-2xl bg-[var(--sage)] px-5 py-4 text-sm leading-6"><LockKeyhole className="mt-0.5 shrink-0 text-[var(--forest)]" size={18} /><p className="m-0">이 페이지는 공개 메뉴에 노출하지 않습니다. 신청 내용은 운영자만 확인할 수 있습니다.</p></div>
            <MembershipApplicationForm preview={preview} cohort={cohort} email={email} groups={(groupResult.data ?? []) as MembershipGroupOption[]} />
          </>
        ) : (
          <>
            <p className="mt-6 max-w-xl text-base leading-8 text-[var(--muted)]">{closed ? `READ ME ${cohort} 모집은 마감되었습니다. 지금은 ${currentMeeting.cohort} 신청을 받고 있어요.` : `READ ME ${cohort} 모집을 준비하고 있습니다. 모집이 시작되면 이 페이지에서 신청할 수 있어요.`}</p>
            {closed && <Link href={`/membership/apply/${currentCohortNumber}`} className="button button--primary mt-8">{currentMeeting.cohort} 신청서로 가기</Link>}
          </>
        )}
      </section>
    </main>
  );
}
