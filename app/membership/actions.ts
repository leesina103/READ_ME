"use server";

import { currentMeeting } from "@/data/currentMeeting";
import { sendAdminReviewEmail } from "@/lib/admin-review-email";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { applicationClient, takeQuota } from "@/lib/supabase/application";
import { validateReferral } from "@/lib/membership/referral";

export type MembershipApplicationState = {
  status: "idle" | "error" | "success";
  message: string;
};

const minBirthYear = 1900;

function textValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function parseBirthYear(value: string) {
  if (!/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  return year >= minBirthYear && year <= new Date().getFullYear() ? year : null;
}

export async function submitMembershipApplicationAction(
  _previousState: MembershipApplicationState,
  formData: FormData
): Promise<MembershipApplicationState> {
  const name = textValue(formData, "name");
  const email = textValue(formData, "email");
  const phone = textValue(formData, "phone").replace(/[^0-9]/g, "");
  const birthYear = parseBirthYear(textValue(formData, "birthYear"));
  const cohort = textValue(formData, "cohort");
  const message = textValue(formData, "message");
  const groupId = textValue(formData, "groupId");
  const privacyConsent = formData.get("privacyConsent") === "on";
  const referralSources = formData.getAll("referralSources").map((value) => typeof value === "string" ? value : "");
  const referralOther = referralSources.includes("기타") ? textValue(formData, "referralOther") : "";
  const referralError = validateReferral(referralSources, referralOther);
  if (referralError) return { status: "error", message: referralError };

  if (formData.getAll("groupId").length !== 1 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(groupId)) {
    return { status: "error", message: "참여할 모임 하나를 선택해 주세요." };
  }

  if (name.length < 2 || name.length > 30) {
    return { status: "error", message: "이름은 2자 이상 30자 이하로 입력해 주세요." };
  }

  if (email.length > 320 || !isValidEmail(email)) {
    return { status: "error", message: "연락받을 이메일을 확인해 주세요." };
  }

  if (birthYear === null) {
    return { status: "error", message: "출생연도를 네 자리 숫자로 확인해 주세요." };
  }

  if (!/^01(0|1|6|7|8|9)[0-9]{7,8}$/.test(phone)) {
    return { status: "error", message: "참여 안내를 받을 전화번호를 확인해 주세요." };
  }

  if (cohort !== currentMeeting.cohort && cohort !== currentMeeting.nextCohort) {
    return { status: "error", message: "현재 신청 가능한 기수의 신청서가 아닙니다." };
  }

  if (!currentMeeting.membershipApplicationsOpen) {
    return { status: "error", message: "지금은 가입 신청을 받지 않습니다." };
  }

  if (message.length > 1000) {
    return { status: "error", message: "남기는 말은 1000자 이하로 작성해 주세요." };
  }

  if (!privacyConsent) {
    return { status: "error", message: "신청 검토를 위한 개인정보 수집에 동의해 주세요." };
  }

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "Supabase 환경변수 설정이 필요합니다." };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user?.email && user.email.toLowerCase() !== email.toLowerCase()) {
    return { status: "error", message: "로그인한 계정의 이메일로 신청해 주세요. 새로고침 후 다시 시도해 주세요." };
  }
  const admin = applicationClient();
  if (!admin) return { status: "error", message: "지금은 요청을 처리할 수 없어요. 운영진에게 문의해 주세요." };
  const allowed = await takeQuota(admin, "membership");
  if (allowed === null) return { status: "error", message: "요청 횟수를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  if (!allowed) return { status: "error", message: "가입 신청은 10분에 5회까지 가능해요. 잠시 뒤 다시 시도해 주세요." };
  const application = {
    p_name: name,
    p_email: email,
    p_phone: phone,
    p_cohort: cohort,
    p_birth_year: birthYear,
    p_group_id: groupId,
    p_message: message
  };
  const { error } = !referralSources.includes("응답하지 않음")
    ? await admin.rpc("submit_membership_application_with_referral", {
        ...application, p_referral_sources: [...new Set(referralSources)], p_referral_other: referralOther
      })
    : await admin.rpc("submit_membership_application", application);

  if (error) {
    if (error.message.includes("interview_no_show_restricted")) return { status: "error", message: "무단 불참일로부터 3개월간 신청이 제한됩니다. 확인이 필요하면 인스타그램 DM으로 문의해 주세요." };
    if (error.message.includes("invalid_application_referral")) return { status: "error", message: "유입 경로와 기타 내용을 확인해 주세요." };
    if (error.message.includes("application_group_unavailable")) return { status: "error", message: "선택한 모임의 신청이 마감되었습니다. 새로고침 후 신청 가능한 모임을 확인해 주세요." };
    if (error.message.includes("application_already_submitted")) return { status: "error", message: "이미 접수된 신청이 있습니다. 모임 변경이 필요하면 운영자에게 문의해 주세요." };
    return { status: "error", message: "신청서를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요." };
  }

  try {
    await sendAdminReviewEmail({
      subject: `가입 신청 접수 · ${cohort} · ${name}`,
      message: "새 가입 신청이 접수되었습니다.",
      details: [`이름: ${name}`, `신청 기수: ${cohort}`, `이메일: ${email}`],
      path: "/admin/applications",
      linkLabel: "가입 신청 검토하러 가기"
    });
  } catch {
    console.error("가입 신청 알림 메일 발송 실패");
  }

  return {
    status: "success",
    message: "운영자가 신청서를 확인한 뒤 문자로 다음 단계를 안내드릴게요."
  };
}
