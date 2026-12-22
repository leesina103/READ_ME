import type { Metadata } from "next";
import { MembershipHome } from "@/components/MembershipHome";
import { getMemberCohortHistory } from "@/lib/membership/access";
import { getTalkSchedule } from "@/lib/membership/talkData";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "멤버십 홈",
  robots: { index: false, follow: false }
};

export default async function MembershipPage() {
  const { member, currentCohortEnded } = await getMemberCohortHistory();
  const supabase = await createClient();
  const { data: transition } = await supabase.rpc("cohort_transitions").eq("user_id", member.user.id)
    .maybeSingle<{ source_cohort: string; target_cohort: string; failed: boolean }>();
  const { schedule } = member.cohort ? await getTalkSchedule(member.cohort) : { schedule: [] };
  return <MembershipHome member={member} transition={transition} schedule={schedule} currentCohortEnded={currentCohortEnded} />;
}
