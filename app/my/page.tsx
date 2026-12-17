import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Settings, UserRound } from "lucide-react";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/auth/actions";
import { ProfileForm } from "@/components/ProfileForm";
import { MemberIntroductionForm } from "@/components/MemberIntroductionForm";
import { SeasonWeekList } from "@/components/SeasonWeekList";
import { cohortNumberFromName } from "@/data/seasonWeeks";
import { themeForCohort } from "@/data/cohortThemes";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getTalkSchedule } from "@/lib/membership/talkData";
import { MembershipGroupDetails } from "@/components/MembershipGroupDetails";
import type { GroupMeeting, MembershipGroupOption } from "@/lib/membership/groupSelection";
import { guideHref } from "@/lib/membership/guides";
import { MyCohortHistory } from "@/components/MyCohortHistory";

export const metadata: Metadata = {
  title: "나의 서재",
  robots: { index: false, follow: false }
};

type MyPageProps = { searchParams: Promise<{ membership?: string }> };

export default async function MyPage({ searchParams }: MyPageProps) {
  const membershipRequired = (await searchParams).membership === "required";
  if (!isSupabaseConfigured()) {
    return (
      <main className="my-page mx-auto max-w-5xl px-6 py-16 md:py-24">
        <p className="eyebrow">MY READ ME</p>
        <h1 className="mt-5 font-serif text-4xl font-medium tracking-[-0.04em] sm:text-5xl">나의 서재</h1>
        <div className="mt-10 rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-8">
          <h2 className="text-xl font-semibold">Supabase 연결이 필요합니다</h2>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">`.env.local`에 프로젝트 URL과 Publishable Key를 등록하면 회원 전용 화면이 활성화됩니다.</p>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login?next=/my");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, display_name, introduction_word, bio, cohort, cohort_message, onboarding_completed_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profile && !profile.onboarding_completed_at) redirect("/onboarding");
  const { data: guideStatus } = await supabase.rpc("my_guide_status");
  if (profile && !profile.cohort && guideStatus) redirect("/guide");

  const [{ data: cohortHistory, error: cohortHistoryError }, { data: cohortSchedule }] = await Promise.all([
    supabase.from("member_cohorts").select("cohort").eq("user_id", user.id),
    profile?.cohort
      ? supabase.from("cohorts").select("starts_at,ends_at").eq("name", profile.cohort).maybeSingle()
      : Promise.resolve({ data: null })
  ]);

  const displayName = profile?.display_name
    ?? (typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name : "READ ME 회원");
  const cohort = profile?.cohort ?? "기수 미지정";
  const cohortNumber = profile?.cohort ? cohortNumberFromName(profile.cohort) : null;
  const cohortTheme = cohortNumber ? themeForCohort(cohortNumber) : null;
  const { schedule } = profile?.cohort ? await getTalkSchedule(profile.cohort) : { schedule: [] };
  const { data: assignment, error: assignmentError } = profile?.cohort
    ? await supabase.from("talk_group_members").select("group_id").eq("user_id", user.id).eq("cohort", profile.cohort).maybeSingle()
    : { data: null, error: null };
  const [groupResult, guideResult] = assignment
    ? await Promise.all([
        supabase.from("talk_groups").select("venue, duration_minutes, talk_meetings(week_number, starts_at, venue)").eq("id", assignment.group_id).maybeSingle(),
        supabase.rpc("member_guide_profiles", { p_group_id: assignment.group_id })
      ])
    : [{ data: null, error: null }, { data: null, error: null }];
  const confirmedGroup = groupResult.data as (Pick<MembershipGroupOption, "venue" | "duration_minutes"> & { talk_meetings: GroupMeeting[] }) | null;
  const guide = guideResult.data?.[0];
  const nicknameLocked = Boolean(
    cohortSchedule?.starts_at && new Date(cohortSchedule.starts_at).getTime() <= Date.now()
  );

  return (
    <main className="my-page mx-auto max-w-5xl px-6 py-16 md:py-24">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="eyebrow">MY READ ME</p>
          <h1 className="mt-5 font-serif text-4xl font-medium tracking-[-0.04em] sm:text-5xl"><span className="text-[var(--forest)]">{displayName}</span>님의 서재</h1>
          <p className="mt-4 text-sm text-[var(--muted)]">{cohort} · {user.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/my/settings"
            aria-label="계정 설정"
            title="계정 설정"
            className="grid size-11 place-items-center rounded-full border border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] transition-colors hover:text-[var(--forest)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
          >
            <Settings size={18} aria-hidden="true" />
          </Link>
          <form action={logoutAction}><button className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-5 py-3 text-sm font-semibold" type="submit">로그아웃</button></form>
        </div>
      </div>

      {membershipRequired && <p className="mt-8 rounded-2xl border border-[var(--line)] bg-[var(--sand)] px-5 py-4 text-sm leading-6">멤버십이 필요한 공간이에요. 멤버십이 만료되었거나 아직 승인 전이라면 운영진에게 문의해 주세요.</p>}
      {guideStatus && <Link href="/guide" className="button button--subtle mt-6">{guideStatus === "active" ? "가이드 모임 관리로 가기" : "가이드 승인 상태 보기"}</Link>}

      {profile?.cohort && <section className="mt-10 rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-7 max-[430px]:p-5" aria-labelledby="my-confirmed-group">
        <h2 id="my-confirmed-group" className="text-xl font-semibold">내 모임</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">READ ME {cohort}</p>
        {assignmentError || groupResult.error || guideResult.error ? <p role="alert" className="mt-4 text-sm leading-7">모임 정보를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.</p>
          : confirmedGroup ? <div className="mt-4"><MembershipGroupDetails showNextMeeting hostName={guide?.nickname ?? "미정"} guideHref={guide ? guideHref(guide.guide_id) : undefined} hostStyle={guide ? guide.introduction || "소개를 준비하고 있어요." : undefined} venue={confirmedGroup.venue} durationMinutes={confirmedGroup.duration_minutes} meetings={[...confirmedGroup.talk_meetings].sort((a, b) => a.week_number - b.week_number)} /></div>
          : <p className="mt-4 text-sm leading-7 text-[var(--muted)]">모임이 확정되면 가이드와 전체 일정을 이곳에서 확인할 수 있어요.</p>}
      </section>}

      <section className="mt-12 rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-7 md:p-8">
        <div className="flex items-start gap-4"><UserRound className="mt-1 shrink-0 text-[var(--forest)]"/><div><h2 className="text-xl font-semibold">회원 정보</h2><p className="mt-2 text-sm leading-6 text-[var(--muted)]">현재 기수는 <strong className="text-[var(--ink)]">{cohort}</strong>입니다. 모임에서 사용하는 닉네임을 관리할 수 있어요.</p></div></div>
        {profileError && <p className="mt-5 text-sm text-[var(--muted)]">회원 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>}
        {profile && <ProfileForm displayName={displayName} nicknameLocked={nicknameLocked} />}
      </section>

      <section id="introduction" className="my-introduction-section">
        <div className="first-meeting-room__section-heading">
          <h2>나의 소개</h2>
          {cohortNumber && (
            <Link
              href={`/membership/talk/${cohortNumber}/0`}
              className="button button--subtle"
            >
              {cohortNumber}기 소개 보러 가기 <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
        <p id="my-sharing-note" className="introduction-sharing-note">첫 모임 전에 나를 소개해 주세요. 현재 기수 동료와 이 기수 담당 가이드·운영자에게 보여요. 첫 만남과 멤버 소개에도 같은 내용이 반영됩니다.</p>
        {profile ? <MemberIntroductionForm introduction={{ introduction_word: profile.introduction_word, bio: profile.bio, cohort_message: profile.cohort_message }} />
          : <p role="alert" className="mt-5 text-sm leading-7 text-[var(--muted)]">소개를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.</p>}
      </section>

      <section className="mt-5 rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-7 md:p-8">
        <div className="flex items-start gap-4"><CalendarDays className="mt-1 shrink-0 text-[var(--forest)]"/><div><h2 className="text-xl font-semibold">나의 현재 기수</h2><p className="mt-2 text-sm leading-6 text-[var(--muted)]">{cohortTheme ? <>READ ME <strong className="text-[var(--ink)]">{cohort}</strong> · {cohortTheme.name}, {cohortTheme.subtitle}</> : "아직 참여 중인 기수가 없어요."}</p></div></div>
        {cohortNumber && (
          <div className="mt-6"><SeasonWeekList cohortNumber={cohortNumber} schedule={schedule} canPreviewAllWeeks={user.app_metadata?.role === "admin"} readOnly={Boolean(cohortSchedule?.ends_at && Date.parse(cohortSchedule.ends_at) <= Date.now())} /></div>
        )}
      </section>

      <section className="my-library-section" aria-labelledby="my-favorite-book">
        <h2 id="my-favorite-book">나의 인생책</h2>
        <p>오래 마음에 남은 책과 그 이유를 멤버들에게 소개해 주세요.</p>
        <div className="my-library-actions">
          <Link href="/membership/community/new?category=books" className="button button--primary">인생책 소개하기</Link>
          <Link href="/membership/community?tab=books" className="button button--ghost">인생책 이야기 보기</Link>
        </div>
      </section>

      <MyCohortHistory
        cohorts={(cohortHistory ?? []).map((row: { cohort: string }) => row.cohort)}
        currentCohort={profile?.cohort ?? null}
        currentCohortEnded={Boolean(cohortSchedule?.ends_at && Date.parse(cohortSchedule.ends_at) <= Date.now())}
        hasError={Boolean(cohortHistoryError)}
      />
    </main>
  );
}
