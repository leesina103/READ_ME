import Link from "next/link";
import { notFound } from "next/navigation";
import { secondCohortPayment } from "@/data/membershipInvitation";
import { ApplicationReceipt } from "@/components/ApplicationReceipt";
import { MembershipHome } from "@/components/MembershipHome";
import { MembershipNav } from "@/components/MembershipNav";
import { CohortTransitionList } from "@/components/CohortTransitionRow";
import { ReapplyPanel } from "@/components/ReapplyPanel";
import { CohortTabs, CohortSettings, cohortSelection } from "@/components/CohortSettings";
import { PaymentList } from "@/components/ReapplyAdmin";
import { ApplicationReviewList } from "@/components/ApplicationReviewList";
import type { Payment, Reapply } from "@/lib/membership/reapply";

export const metadata = { title: "재참여 미리보기", robots: { index: false, follow: false } };

const terms = { cohort:"2기", opens:"2027-01-01", closes:"2027-01-31", deadline:"2027-01-31",
  ...secondCohortPayment };
const group = { id:"sample", host_name:"리미", host_style:"", venue:"서울 예시 모임 공간", duration_minutes:180,
  meetings:[1,3,5,7].map((week_number,i) => ({week_number,starts_at:new Date(Date.UTC(2027,2,6+i*14,6)).toISOString()})) };
const payment = { id:"one", name:"예시 회원", email:"test@example.invalid", phone:"01000000000", source:"1기", cohort:"2기",
  payer:"예시 회원", fee:terms.fee, requested_at:"2027-01-05T04:30:00Z", confirmed_at:null, application_id:null, status:null, note:"" } satisfies Payment;
const confirmed = {...payment,id:"two",name:"예시 둘",payer:"예시 둘",confirmed_at:"2027-01-05T06:00:00Z"};
const views = { open:"재참여 신청", signed:"입금 대기", waiting:"확인 중", scheduling:"일정 대기", confirmed:"입금 확인 완료", guestPending:"신규 신청 완료", pending:"재참여 신청 완료", approved:"참여 확정", settings:"기수 설정", payments:"참여 현황", applications:"신청서 검토", newApproved:"신규 승인 후", returningApproved:"재참여 승인 후", transition:"회원 전환 안내", roster:"전환 예정 명단" };

export default async function Preview({ searchParams }: { searchParams: Promise<{view?: string; cohort?: string; draft?: string}> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const {view = "open"} = await searchParams;
  if (!Object.hasOwn(views,view)) notFound();
  if (view === "transition" || view === "roster") {
    const memberView = view === "transition";
    const row = { id:"sample", display_name:"김예시", source_cohort:"1기", target_cohort:"2기",
      ends_at:"2027-02-28T14:59:59Z", group_name:"토요일 모임", as_guide:false, failed:false };
    return <>
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-4 text-sm">
        <p>로컬 미리보기 · 회원과 일정은 예시이며 전환 예약은 변경되지 않습니다.</p>
        <Link className="button button--ghost" href={memberView ? "/preview/reapply?view=roster" : "/preview/reapply?view=transition"}>
          {memberView ? "관리자 명단 보기" : "회원 화면 보기"}
        </Link>
      </div>
      {memberView ? <>
        <MembershipNav cohortNumber={1} />
        <MembershipHome member={{ displayName:row.display_name, cohort:row.source_cohort, cohortNumber:1 }}
          transition={row} schedule={[]} currentCohortEnded={false} />
      </> : <main className="mx-auto max-w-5xl px-6 py-8">
        <p className="eyebrow">COHORT SCHEDULE</p>
        <h1 className="mt-5 font-serif text-4xl font-medium tracking-[-0.04em] sm:text-5xl">기수 일정 관리</h1>
        <h2 className="mt-8 text-2xl font-semibold">모임별 참여 명단</h2>
        <CohortTransitionList rows={[row]} preview />
      </main>}
    </>;
  }
  if (view === "settings") {
    const {cohort,draft} = await searchParams;
    const {names,selected,schedule} = cohortSelection([
      {name:"1기",starts_at:"2026-12-14T00:00:00+09:00",ends_at:"2027-02-14T23:59:59+09:00",member_count:6,application_open:false},
      {name:"2기",starts_at:"2027-03-01T00:00:00+09:00",ends_at:null,member_count:0,application_open:true}
    ],cohort);
    const active = cohort === "new" ? "new" : selected;
    return <main className="mx-auto max-w-5xl px-6 py-10">
      <p>로컬 미리보기 · 일정과 회원 수는 예시이며 저장되지 않습니다.</p>
      <h1 className="mt-6 font-serif text-3xl">기수 일정 관리</h1>
      <CohortTabs names={names} selected={active} base="/preview/reapply?view=settings" />
      <CohortSettings selected={active} schedule={active === "new" || (draft === "1" && active === "2기") ? undefined : schedule} settings={[terms]} now={Date.now()} preview />
    </main>;
  }
  const approved = view === "newApproved" || view === "returningApproved";
  const returning = view !== "newApproved";
  const info: Reapply = view === "open" || view === "signed" ? {...terms,state:"open",name:payment.name,phone:payment.phone,signed_at:view === "signed" ? payment.requested_at : undefined} : {...payment,state:view as "waiting" | "scheduling" | "confirmed" | "pending" | "approved"};
  return <div className="mx-auto max-w-5xl space-y-6 px-4 py-10">
    <p className="rounded-2xl bg-[var(--sand)] p-4">로컬 미리보기 · 실제 계좌이므로 입금하지 마세요. 일정과 회원은 예시이며 저장과 메일 발송은 되지 않습니다.</p>
    <nav className="flex flex-wrap gap-2" aria-label="재참여 미리보기">
      {Object.entries(views).map(([key,label]) => <Link key={key} href={"/preview/reapply?view="+key} className={view === key ? "button button--primary" : "button button--ghost"}>{label}</Link>)}
      <Link className="button button--ghost" href="/membership/apply/2?preview=1&returning=1">신청서 작성</Link>
    </nav>
    {view === "approved" || view === "pending" || view === "guestPending" ? <div className="py-6">
      <ApplicationReceipt cohort={terms.cohort} group={group} fee={terms.fee} name={view === "guestPending" ? "이예시" : "김예시"} returning={view !== "guestPending"} approved={view === "approved"} />
    </div> :
      view === "payments" ? <PaymentList rows={[{...payment,id:"signup",awaiting_payment:true,signed_at:payment.requested_at},{...payment,source:"신규",name:"예시 신규",email:null,phone:null},confirmed,{...confirmed,id:"three",application_id:1,status:"pending",name:"예시 셋",payer:"예시 셋"},
        {...confirmed,id:"four",application_id:2,status:"approved",name:"예시 넷",payer:"예시 넷"}]} focus="signup" preview /> :
      (view === "applications" || approved) ? <fieldset disabled={!approved} className="min-w-0"><ApplicationReviewList key={view} focus={1} totals={[]} applications={[{
        id:1,preview:true,name:returning ? "예시 셋" : "예시 신규",email:payment.email,phone:payment.phone,cohort:"2기",active_cohort:returning ? "1기" : null,returning_member:returning,
        paid:true,scheduled:approved && returning,birth_year:1990,referral_sources:null,referral_other:null,message:"",status:approved ? "approved" : "pending",admin_note:"",
        created_at:payment.requested_at,reviewed_at:null,group_id:group.id,host_name:group.host_name,venue:group.venue,duration_minutes:group.duration_minutes,meetings:group.meetings
      }]} /></fieldset> : <><ReapplyPanel key={view} info={info} groups={[group]} preview />
        {info.state === "open" && <details><summary>입금 전 환불 기준</summary><p className="whitespace-pre-wrap">{info.refund}</p></details>}</>}
  </div>;
}
