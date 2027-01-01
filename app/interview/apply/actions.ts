"use server";

import { getHeaderState, recruitmentOpen } from "@/lib/supabase/header-state";
import { revalidatePath } from "next/cache";
import {
  sendInterviewConfirmation,
  type InterviewNotificationStatus
} from "@/lib/interview/confirmation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { applicationClient, takeQuota } from "@/lib/supabase/application";
import { bookingManagementPath } from "@/lib/interview/booking";
import { interviewAgeError } from "@/lib/interview/age";
import { sendInterviewAdminNotification } from "@/lib/interview/admin-notification";

export type InterviewApplicationState = {
  status: "idle" | "error" | "success";
  message: string;
  startsAt?: string;
  notificationStatus?: InterviewNotificationStatus;
  managementPath?: string;
};

function textValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function submitInterviewApplicationAction(
  _previousState: InterviewApplicationState,
  formData: FormData
): Promise<InterviewApplicationState> {
  const ageError = interviewAgeError(textValue(formData, "birthYear"));
  if (ageError) return { status: "error", message: ageError };

  const slotId = Number(textValue(formData, "slotId"));
  const name = textValue(formData, "name");
  const phone = textValue(formData, "phone").replace(/[^0-9]/g, "");
  const privacyConsent = formData.get("privacyConsent") === "on";

  if (!Number.isInteger(slotId) || slotId < 1) {
    return { status: "error", message: "인터뷰 날짜와 시간을 선택해 주세요." };
  }

  if (name.length < 2 || name.length > 30) {
    return { status: "error", message: "이름은 2자 이상 30자 이하로 입력해 주세요." };
  }

  if (!/^01(0|1|6|7|8|9)[0-9]{7,8}$/.test(phone)) {
    return { status: "error", message: "안내받을 전화번호를 확인해 주세요." };
  }

  if (!privacyConsent) {
    return { status: "error", message: "인터뷰 예약을 위한 개인정보 수집에 동의해 주세요." };
  }

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "예약 저장소 연결이 필요합니다." };
  }

  if ((await getHeaderState()).isMember) return { status: "error", message: "기존 회원은 재참여 신청을 이용해 주세요." };
  if (!(await recruitmentOpen())) return { status: "error", message: "지금은 인터뷰 예약을 받지 않아요. 모집 기간을 확인해 주세요." };
  const admin = applicationClient();
  if (!admin) return { status: "error", message: "지금은 요청을 처리할 수 없어요. 운영진에게 문의해 주세요." };
  const allowed = await takeQuota(admin, "interview");
  if (allowed === null) return { status: "error", message: "요청 횟수를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  if (!allowed) return { status: "error", message: "인터뷰 예약은 10분에 3회까지 가능해요. 잠시 뒤 다시 시도해 주세요." };
  const { data, error } = await admin.rpc("book_interview_with_management", {
    p_slot_id: slotId,
    p_name: name,
    p_phone: phone
  });

  if (error) {
    if (error.message.includes("slot_unavailable")) {
      return { status: "error", message: "방금 선택한 시간이 마감되었습니다. 다른 시간을 선택해 주세요." };
    }

    if (error.message.includes("already_applied")) {
      return { status: "error", message: "이미 예정된 인터뷰가 있어요. 예약 완료 화면이나 문자로 받은 ‘예약 변경·취소’ 링크를 이용해 주세요." };
    }
    if (error.message.includes("interview_no_show_restricted")) {
      return { status: "error", message: "무단 불참일로부터 3개월간 신청이 제한됩니다. 확인이 필요하면 인스타그램 DM으로 문의해 주세요." };
    }

    return { status: "error", message: "예약을 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요." };
  }

  const booking = Array.isArray(data) ? data[0] : null;
  const startsAt = typeof booking?.starts_at === "string" ? booking.starts_at : "";

  if (!startsAt) {
    return { status: "error", message: "예약 시간을 확인하지 못했습니다. 운영진에게 문의해 주세요." };
  }

  const [notificationStatus] = await Promise.all([
    sendInterviewConfirmation({ name, phone, startsAt, managementToken: booking.management_token, applicationId: booking.application_id }),
    sendInterviewAdminNotification({ applicationId: booking.application_id, startsAt, name, phone, managementToken: booking.management_token })
  ]);
  revalidatePath("/interview/apply");

  return {
    status: "success",
    message: "인터뷰 예약이 완료되었습니다.",
    startsAt,
    notificationStatus,
    managementPath: bookingManagementPath(booking.management_token)
  };
}
