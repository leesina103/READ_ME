import { redirect } from "next/navigation";
import { requireActiveMembership } from "@/lib/membership/access";
import { invitationPath, targetCohort } from "@/lib/membership/reapply";

export default async function ReapplyPage() {
  const member = await requireActiveMembership();
  redirect(invitationPath(targetCohort(member.ownCohort)));
}
