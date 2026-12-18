"use server";

import { revalidatePath } from "next/cache";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export type ApplicationReviewState = {
  status: "idle" | "error" | "success";
  message: string;
};

function textValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function reviewMembershipApplicationAction(
  _previousState: ApplicationReviewState,
  formData: FormData
): Promise<ApplicationReviewState> {
  const applicationId = Number(textValue(formData, "applicationId"));
  const decision = textValue(formData, "decision");
  const adminNote = textValue(formData, "adminNote");

  if (!Number.isInteger(applicationId) || applicationId < 1 || !["approved", "rejected"].includes(decision)) {
    return { status: "error", message: "잘못된 검토 요청입니다." };
  }

  if (adminNote.length > 1000) {
    return { status: "error", message: "관리자 메모는 1000자 이하로 작성해 주세요." };
  }

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "Supabase 환경변수 설정이 필요합니다." };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user || user.app_metadata?.role !== "admin") {
    return { status: "error", message: "관리자 권한이 필요합니다." };
  }

  const { error } = await supabase.rpc("review_membership_application", {
    p_application_id: applicationId,
    p_decision: decision,
    p_admin_note: adminNote
  });

  if (error) {
    if (error.message.includes("transition_conflict")) return { status: "error", message: "이미 다른 모임에 전환 예약이 있습니다. 모임별 명단을 확인해 주세요." };
    if (error.message.includes("invalid_cohort_transition")) return { status: "error", message: "현재 기수보다 늦게 시작하는 기수로만 전환할 수 있어요. 기수 일정을 확인해 주세요." };
    if (error.message.includes("talk_group_full")) return { status: "error", message: "선택한 모임의 정원 6명이 찼습니다. 신청자와 일정을 상의해 주세요." };
    if (error.message.includes("application_group_unavailable")) return { status: "error", message: "선택한 모임이 종료되었거나 더 이상 존재하지 않습니다." };
    const message = error.message.includes("application_already_reviewed")
      ? "이미 검토가 끝난 신청입니다."
      : error.message.includes("member_profile_not_found")
        ? "회원 정보를 찾지 못해 기수를 반영하지 못했습니다."
        : error.message.includes("invitation_claim_invalid")
          ? "가입 허용 명단 상태가 올바르지 않습니다. 데이터를 확인해 주세요."
          : "신청 상태를 변경하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
    return { status: "error", message };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/applications");
  revalidatePath("/admin/cohorts");
  revalidatePath("/my");
  revalidatePath("/membership", "layout");
  return {
    status: "success",
    message: decision === "approved" ? "승인했습니다. 재참여 회원은 현재 기수가 끝나면 자동으로 전환됩니다." : "신청을 거절 처리했습니다."
  };
}

export async function archiveMembershipApplicationAction(
  _previousState: ApplicationReviewState,
  formData: FormData
): Promise<ApplicationReviewState> {
  const applicationId = Number(textValue(formData, "applicationId"));

  if (!Number.isInteger(applicationId) || applicationId < 1) {
    return { status: "error", message: "잘못된 요청입니다." };
  }

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "Supabase 환경변수 설정이 필요합니다." };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user || user.app_metadata?.role !== "admin") {
    return { status: "error", message: "관리자 권한이 필요합니다." };
  }

  const archivedAt = textValue(formData, "archivedAt");
  if (archivedAt) {
    const { data, error } = await supabase.rpc("restore_membership_application", {
      p_application_id: applicationId, p_archived_at: archivedAt
    });
    if (error || data !== true) return { status: "error", message: "복원하지 못했습니다. 새로고침 후 보관 상태를 확인해 주세요." };
  } else {
    const { error } = await supabase.rpc("archive_membership_application", {
      p_application_id: applicationId
    });

    if (error) {
      const message = error.message.includes("application_not_reviewed")
        ? "검토를 마친 신청만 보관할 수 있습니다."
        : "신청을 보관하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
      return { status: "error", message };
    }
  }
  revalidatePath("/admin");
  revalidatePath("/admin/applications");
  return { status: "success", message: archivedAt ? "완료 목록으로 복원했습니다." : "신청을 보관했습니다." };
}
