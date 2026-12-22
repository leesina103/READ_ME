import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { ApplicationReceipt, type Receipt } from "@/components/ApplicationReceipt";
import { ReapplyPanel } from "@/components/ReapplyPanel";
import { MembershipApplicationForm } from "@/components/MembershipApplicationForm";
import { applicationPath, invitationPath, type Reapply } from "@/lib/membership/reapply";
import { currentMeeting } from "@/data/currentMeeting";
import { cohortNumberFromName } from "@/data/seasonWeeks";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { applicationClient } from "@/lib/supabase/application";
import { createClient } from "@/lib/supabase/server";
import type { MembershipGroupOption } from "@/lib/membership/groupSelection";

const currentCohortNumber = cohortNumberFromName(currentMeeting.cohort);

type MembershipApplyPageProps = { params: Promise<{ cohort: string }>; searchParams: Promise<{ preview?: string; returning?: string; payment?: string; beforePayment?: string }> };

function parseCohortNumber(value: string) {
  return /^\d+$/.test(value) ? Number(value) : null;
}

export async function generateMetadata({ params }: MembershipApplyPageProps): Promise<Metadata> {
  const cohortNumber = parseCohortNumber((await params).cohort);
  if (cohortNumber === null) return {};
  return { title: `${cohortNumber}기 참여 신청`, description: `READ ME ${cohortNumber}기 참여 절차를 확인하고 신청서를 작성합니다.` };
}

export default async function MembershipApplyPage({ params, searchParams }: MembershipApplyPageProps) {
  const preview = process.env.NODE_ENV === "development" && (await searchParams).preview === "1";
  const cohortNumber = parseCohortNumber((await params).cohort);
  if (currentCohortNumber === null || cohortNumber === null || cohortNumber < 1 || cohortNumber > currentCohortNumber + 1) notFound();

  const cohort = `${cohortNumber}기`;
  const previewMember = preview && (await searchParams).returning === "1";
  const payment = previewMember ? undefined : (await searchParams).payment;
  const closed = cohortNumber < currentCohortNumber;
  const open = preview || (!closed && currentMeeting.membershipApplicationsOpen);
  const configured = isSupabaseConfigured();
  const supabase = !preview && configured ? await createClient() : null;
  const auth = await supabase?.auth.getUser();
  const user = auth?.data.user;
  const login = "/login?next=" + encodeURIComponent(applicationPath(cohort));
  const unavailable = <main role="alert" className="mx-auto max-w-3xl px-6 py-16">회원 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.</main>;
  if (auth?.error && auth.error.name !== "AuthSessionMissingError") return unavailable;
  if (!preview && !user && (await searchParams).returning === "1") redirect(login);
  let member: Reapply | null | undefined;
  if (supabase && user) {
    const { data: profile, error } = await supabase.from("profiles").select("cohort").eq("id", user.id).maybeSingle();
    if (error) return unavailable;
    if (profile?.cohort) {
      const { data, error } = await supabase.rpc("my_reapply", { p_cohort: cohort });
      if (error) return unavailable;
      member = data ?? null;
    }
  }
  if (previewMember && (await searchParams).beforePayment === "1") member = {state:"preparing",cohort};
  if (member !== undefined && member?.state !== "confirmed" && cohort === currentMeeting.nextCohort) {
    if (user && (member?.state === "pending" || member?.state === "approved")) {
      const saved = await applicationClient()?.rpc("application_receipt", {
        p_cohort: cohort, p_user: user.id, p_payment: null
      });
      if (saved?.data) return <main className="section section-shell">
        <ApplicationReceipt cohort={cohort} {...saved.data as Receipt} returning />
      </main>;
    }
    return <main className="mx-auto max-w-3xl px-6 py-16 md:py-24">
      <section className="space-y-6 rounded-[32px] border border-[var(--line)] bg-[var(--paper)] p-7 sm:p-10">
        <p className="eyebrow">MEMBERSHIP APPLICATION</p>
        <h1 className="font-serif text-3xl font-medium">{cohort} 참여 신청</h1>
        {member?.state === "open" || member?.state === "preparing" ? <>
          <p className="leading-7">아직 입금 확인 전이에요. 운영자가 입금을 확인하고 모임 일정이 공개되면 여기서 신청서를 작성할 수 있어요.</p>
          {member.state === "preparing" && <p>회비와 입금 계좌를 준비하고 있어요.</p>}
        </> : <ReapplyPanel info={member} groups={[]} />}
        <Link className="button button--primary" href={invitationPath(cohort) + "#registration"}>{cohort} 초대장 보기</Link>
      </section>
    </main>;
  }
  let fee = member?.state === "confirmed" ? member.fee : undefined;
  if (!preview && !member && payment) {
    const valid = await applicationClient()?.rpc("application_receipt", { p_cohort: cohort, p_user: null, p_payment: payment });
    fee = valid?.data?.fee;
    if (!valid?.data) return <main className="mx-auto max-w-3xl px-6 py-16" role="alert">
      {valid?.error && valid.error.code !== "22P02" || !valid ? "신청서 링크를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요." : "사용할 수 없는 신청서 링크예요. 이미 제출하셨다면 다시 작성할 필요가 없어요. 그 외에는 운영자에게 최신 링크를 요청해 주세요."}
    </main>;
  }
  const returning = previewMember ? { name: "김예시", phone: "010-0000-0000", birthYear: 1990 }
    : member?.state === "confirmed" ? member.defaults ?? {} : undefined;
  const awaitingInvite = !preview && !member && cohort === currentMeeting.nextCohort && !payment;
  const groupResult = preview ? {
    error: null,
    data: [{
      id: "preview", host_name: "리미", host_style: "", venue: "", duration_minutes: 180,
      meetings: [1, 3, 5, 7].map(week_number => ({
        week_number, starts_at: new Date(Date.now() + week_number * 7 * 86400000).toISOString().slice(0, 10) + "T15:00:00+09:00"
      }))
    }]
  } : supabase && !awaitingInvite && open
    ? await supabase.rpc("membership_group_options", { p_cohort: cohort })
    : { data: [], error: null };

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-16 md:py-24 has-[.application-receipt]:[&>a]:hidden">
      <Link href="/meeting" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--muted)]"><ArrowLeft size={16} /> 현재 모임으로 돌아가기</Link>
      <section className="mt-8 rounded-[32px] border border-[var(--line)] bg-[var(--paper)] p-7 sm:p-10 md:p-12 has-[.application-receipt]:[&>h1]:hidden has-[.application-receipt]:[&>.eyebrow]:hidden has-[.application-receipt]:border-0 has-[.application-receipt]:bg-transparent has-[.application-receipt]:p-0">
        <p className="eyebrow">MEMBERSHIP APPLICATION</p>
        <h1 className="mt-5 font-serif text-4xl font-medium leading-[1.15] tracking-[-0.04em] sm:text-5xl">{cohort} 참여 신청</h1>
        {preview && <p role="status" className="mt-4">로컬 미리보기 · 예시 모임이며 실제 신청은 되지 않습니다.</p>}
        {!preview && !user && !closed && !payment && <div className="mt-6 rounded-2xl bg-[var(--sand)] p-5 leading-7">
          <p>이전에 READ ME에 참여하셨나요? 기존 계정으로 로그인하면 인터뷰 없이 신청할 수 있어요.</p>
          <Link href={login} className="mt-2 inline-block font-semibold underline">기존 회원 로그인</Link>
        </div>}
        {!preview && (!configured || groupResult.error) ? (
          <p role="alert" className="mt-6">모임 정보를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.</p>
        ) : awaitingInvite ? (
          <p className="mt-6 leading-8">처음 참여하시는 분은 인터뷰 후 받은 초대장에서 입금 확인을 요청해 주세요. 확인 후 문자로 보내드린 링크에서 참여 신청서를 작성할 수 있어요.<Link className="block underline" href="/interview">인터뷰 안내 보기</Link></p>
        ) : open && !groupResult.data?.length ? (
          <div className="mt-6 leading-8">
            {payment ? <p>현재 선택할 수 있는 모임이 없어요. 일정이 열리면 문자로 받은 이 링크를 다시 열어 주세요.</p> : <>
            {member ? <p>입금을 확인했어요. 선택할 수 있는 일정이 열리면 이곳에서 신청서를 작성해 주세요.</p> : <>
              <p>처음 참여하시는 분은 인터뷰를 먼저 예약해 주세요. 이미 인터뷰를 마치셨다면 모임 일정이 열릴 때까지 기다려 주세요.</p>
              <Link className="mt-2 inline-block underline" href="/interview">인터뷰 안내 보기</Link>
            </>}
            </>}
          </div>
        ) : open ? (
          <MembershipApplicationForm fee={fee} payment={payment} preview={preview} cohort={cohort} returning={returning} email={previewMember ? "member@example.test" : user?.email} groups={(groupResult.data ?? []) as MembershipGroupOption[]}>
            <p className="mt-6 max-w-xl text-base leading-8 text-[var(--muted)]">{returning ? "입금을 확인했어요. 참여할 모임을 선택하고 연락처를 확인해 주세요. 비어 있는 항목만 채우면 기존 계정으로 신청할 수 있어요." : payment ? "입금 확인을 요청할 때 적은 이름과 회원가입에 사용할 이메일을 입력해 주세요." : "처음 참여하시는 분은 인터뷰와 입금 확인을 마친 뒤 신청서를 작성해 주세요. 승인 후 같은 이름과 이메일로 회원가입해 주세요."}</p>
            <div className="mt-7 flex items-start gap-3 rounded-2xl bg-[var(--sage)] px-5 py-4 text-sm leading-6"><LockKeyhole className="mt-0.5 shrink-0 text-[var(--forest)]" size={18} /><p className="m-0">신청 내용은 운영자만 확인할 수 있습니다.</p></div>
          </MembershipApplicationForm>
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
