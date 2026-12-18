"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/next-path";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { getSupabaseConfig, isSupabaseConfigured } from "@/lib/supabase/config";
import { cohortNumberFromName, findSeasonWeek } from "@/data/seasonWeeks";
import { authCallbackUrl } from "@/lib/auth/site-url";
import { sendGuideApprovalNotification } from "@/lib/guide/admin-notification";

export type FormActionState = {
  status: "idle" | "error" | "success";
  message: string;
};

function textValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function authErrorMessage(code?: string) {
  switch (code) {
    case "invalid_credentials":
      return "이메일 또는 비밀번호를 확인해 주세요.";
    case "email_not_confirmed":
      return "이메일 인증을 완료한 뒤 로그인해 주세요.";
    case "user_already_exists":
    case "email_exists":
      return "이미 가입된 계정이에요. 로그인해 주세요.";
    case "weak_password":
      return "조금 더 안전한 비밀번호를 사용해 주세요.";
    case "over_email_send_rate_limit":
      return "인증 메일 요청이 많습니다. 잠시 뒤 다시 시도해 주세요.";
    default:
      return "요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
  }
}

const nicknameLockedMessage = "기수가 시작되어 닉네임을 바꿀 수 없어요.";

export type AuthField = "displayName" | "email" | "password";
export type AuthFormState = FormActionState & {
  field?: AuthField;
  canResendConfirmation?: boolean;
  showLogin?: boolean;
  challenge?: string;
  proof?: string;
  values?: { displayName?: string; email?: string };
};

function authFieldError(field: AuthField, message: string, extra: Omit<AuthFormState, "status" | "message" | "field"> = {}): AuthFormState {
  return { status: "error", field, message, ...extra };
}

export async function loginAction(
  _previousState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const loginId = textValue(formData, "email");
  const password = textValue(formData, "password");
  const next = safeNextPath(textValue(formData, "next"), "/my");
  const values = { email: loginId };

  if (!loginId) return authFieldError("email", "이메일을 입력해 주세요.");
  if (!password) return authFieldError("password", "비밀번호를 입력해 주세요.", { values });

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "Supabase 환경변수 설정이 필요합니다.", values };
  }

  const isAdminAlias = loginId.toLowerCase() === "admin";
  const email = isAdminAlias
    ? process.env.ADMIN_LOGIN_EMAIL?.trim()
    : loginId;

  if (!email) {
    return { status: "error", message: "관리자 로그인 설정이 필요합니다.", values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    const message = authErrorMessage(error.code);
    return error.code === "email_not_confirmed"
      ? authFieldError("email", message, { canResendConfirmation: true, values })
      : { status: "error", message, values };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarding_completed_at")
    .eq("id", data.user.id)
    .maybeSingle();

  revalidatePath("/", "layout");
  if (isAdminAlias) redirect("/admin");
  redirect(profile?.onboarding_completed_at ? next : "/onboarding");
}

export async function resendConfirmationAction(
  _previousState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const email = textValue(formData, "email");
  const values = { email };

  if (!email) return { status: "error", message: "이메일을 입력해 주세요." };
  if (!isSupabaseConfigured()) return { status: "error", message: "Supabase 환경변수 설정이 필요합니다.", values };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: authCallbackUrl("/onboarding") }
  });

  if (error) {
    const message = error.code === "over_email_send_rate_limit"
      ? "인증 메일 요청이 많습니다. 잠시 뒤 다시 시도해 주세요."
      : "인증 메일을 다시 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
    return { status: "error", message, values };
  }

  return { status: "success", message: "인증 메일을 다시 보냈습니다. 메일함을 확인해 주세요.", values };
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function signupAction(
  _previousState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const displayName = textValue(formData, "displayName");
  const email = textValue(formData, "email");
  const password = textValue(formData, "password");
  const values = { displayName, email };

  if (displayName.length < 2 || displayName.length > 30) {
    return authFieldError("displayName", "이름은 2자 이상 30자 이하로 입력해 주세요.", { values });
  }

  if (!email) return authFieldError("email", "이메일을 입력해 주세요.", { values });
  const guideToken = textValue(formData, "guideToken");
  if (!guideToken) {
    const config = getSupabaseConfig();
    const key = process.env.SUPABASE_SECRET_KEY?.trim();
    const mailKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.MEMBER_SIGNUP_EMAIL_FROM?.trim();
    const failure: AuthFormState = { status: "error", message: "가입 요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.", values };
    if (!config || !key || !mailKey || !from) return failure;
    const admin = createAdminClient(config.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const identity = { p_email: email.toLowerCase(), p_name: displayName };
    const proof = textValue(formData, "proof");
    const challenge = textValue(formData, "challenge");
    const expired: AuthFormState = { status: "error", message: "인증이 만료됐거나 시도 횟수를 초과했어요. 인증번호를 새로 받아 주세요.", values };

    if (proof) {
      const valid = await admin.rpc("member_proof_valid", { ...identity, p_hash: digest(proof) });
      if (valid.error) return failure;
      if (!valid.data) return expired;
      if (password.length < 8) return authFieldError("password", "비밀번호는 8자 이상 입력해 주세요.", { values, proof });
      const { error } = await admin.auth.admin.createUser({
        email: identity.p_email, password, email_confirm: true,
        user_metadata: { display_name: displayName, member_proof: proof }
      });
      if (error?.code === "weak_password") return authFieldError("password", authErrorMessage(error.code), { values, proof });
      if (error) return { ...failure, message: authErrorMessage(error.code), showLogin: ["email_exists", "user_already_exists"].includes(error.code ?? "") };
      redirect("/login?message=" + encodeURIComponent("회원가입을 마쳤어요. 설정한 비밀번호로 로그인해 주세요."));
    }

    if (challenge && !formData.has("resend")) {
      const code = textValue(formData, "code");
      const nextProof = randomBytes(32).toString("hex");
      const result = await admin.rpc("verify_member_code", {
        ...identity, p_challenge: digest(challenge), p_hash: digest(challenge + ":" + code), p_proof: digest(nextProof)
      });
      if (result.error) return { ...failure, challenge };
      if (result.data === "invalid") return { ...failure, challenge, message: "인증번호가 맞지 않아요. 다시 확인해 주세요." };
      if (result.data !== "verified") return expired;
      return { status: "success", message: "이메일 인증을 마쳤어요. 10분 안에 비밀번호를 설정해 주세요.", values, proof: nextProof };
    }

    const nextChallenge = randomBytes(32).toString("hex");
    const code = randomInt(1000000).toString().padStart(6, "0");
    const { data: signupStatus, error } = await admin.rpc("request_member_code", {
      ...identity, p_challenge: digest(nextChallenge), p_hash: digest(nextChallenge + ":" + code)
    });
    if (error) return failure;
    switch (signupStatus) {
      case "limited":
        return { ...failure, challenge, message: "인증번호는 1분에 한 번, 1시간에 최대 5번 받을 수 있어요. 잠시 후 다시 시도해 주세요." };
      case "sent": {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: "Bearer " + mailKey, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: [identity.p_email], subject: "READ ME 회원가입 인증번호",
            text: "인증번호는 " + code + "입니다. 10분 안에 가입 화면에 입력해 주세요. 직접 요청하지 않았다면 이 메일을 무시해 주세요." }),
          signal: AbortSignal.timeout(10000)
        }).catch(() => null);
        if (!response?.ok) return { ...failure, message: "인증번호를 보내지 못했어요. 1분 뒤 다시 시도해 주세요." };
        return { status: "success", values, challenge: nextChallenge, message: "인증번호를 보냈어요. 이 화면에서 10분 안에 입력해 주세요." };
      }
      case "pending":
        return { status: "error", message: "아직 가입 신청을 검토하고 있어요. 승인 안내를 받은 후 회원가입을 진행해 주세요.", values };
      case "mismatch":
        return { status: "error", message: "가입 신청서에 적은 이름과 이메일을 다시 확인해 주세요.", values };
      case "unconfirmed":
        return { status: "error", message: "이미 회원가입을 진행하셨어요.\n가입할 때 입력한 이메일과 비밀번호로 로그인을 시도하면 ‘인증 메일 다시 보내기’가 나타나요.", showLogin: true, values };
      case "registered":
        return { status: "error", message: authErrorMessage("user_already_exists"), showLogin: true, values };
      default:
        return { status: "error", message: "가입 상태를 확인할 수 없어요. 운영진에게 문의해 주세요.", values };
    }
  }

  if (password.length < 8) return authFieldError("password", "비밀번호는 8자 이상 입력해 주세요.", { values });
  const supabase = await createClient();
  const invitation = await supabase.rpc("guide_invitation_valid", { p_token: guideToken });
  if (invitation.error) return { status: "error", message: "가입 허용 명단을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.", values };
  if (!invitation.data) return { status: "error", message: "사용할 수 없는 가이드 초대입니다. 운영자에게 새 링크를 요청해 주세요.", values };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName, guide_token: guideToken },
      emailRedirectTo: authCallbackUrl("/onboarding")
    }
  });

  if (error) {
    const message = authErrorMessage(error.code);
    if (error.code === "user_already_exists" || error.code === "email_exists") return { status: "error", message, showLogin: true, values };
    if (error.code === "weak_password") return authFieldError("password", message, { values });
    return { status: "error", message, values };
  }

  if (data.session) {
    revalidatePath("/", "layout");
    redirect("/onboarding");
  }

  return {
    status: "success",
    message: "가입 확인 메일을 보냈습니다. 메일 링크를 열고 ‘이메일 인증 완료하기’를 눌러 주세요."
  };
}

export type OnboardingField = "displayName";
export type OnboardingFormState = FormActionState & { field?: OnboardingField };

export async function completeOnboardingAction(
  _previousState: OnboardingFormState,
  formData: FormData
): Promise<OnboardingFormState> {
  const displayName = textValue(formData, "displayName");

  if (displayName.length < 2 || displayName.length > 30) {
    return { status: "error", field: "displayName", message: "닉네임은 2자 이상 30자 이하로 입력해 주세요." };
  }

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "Supabase 환경변수 설정이 필요합니다." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_member_onboarding", {
    p_display_name: displayName
  });

  if (error) {
    return { status: "error", message: "회원 정보를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요." };
  }

  await sendGuideApprovalNotification(supabase);
  revalidatePath("/my");
  redirect("/my");
}

function withJosa(word: string, batchimForm: string, openForm: string) {
  const lastChar = word.charCodeAt(word.length - 1);
  const hasBatchim = lastChar >= 0xac00 && lastChar <= 0xd7a3 && (lastChar - 0xac00) % 28 > 0;
  return `${word}${hasBatchim ? batchimForm : openForm}`;
}

const profileFields = {
  guideIntroduction: { column: "guide_introduction", label: "가이드 소개", min: 0, max: 600 },
  displayName: { column: "display_name", label: "닉네임", min: 2, max: 30 },
  bio: { column: "bio", label: "자기소개", min: 2, max: 200 },
  cohortMessage: { column: "cohort_message", label: "동료들에게 하고 싶은 말", min: 2, max: 300 }
} as const;

export type ProfileFieldName = keyof typeof profileFields;

export async function updateProfileFieldAction(
  _previousState: FormActionState,
  formData: FormData
): Promise<FormActionState> {
  const fieldName = textValue(formData, "field") as ProfileFieldName;
  const field = profileFields[fieldName];

  if (!field) return { status: "error", message: "알 수 없는 항목입니다." };

  const value = textValue(formData, "value");

  if (value.length < field.min || value.length > field.max) {
    return { status: "error", message: `${withJosa(field.label, "은", "는")} ${field.min}자 이상 ${field.max}자 이하로 입력해 주세요.` };
  }

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "Supabase 환경변수 설정이 필요합니다." };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return { status: "error", message: "로그인이 만료되었습니다. 다시 로그인해 주세요." };

  if (fieldName === "guideIntroduction") {
    const { data: status } = await supabase.rpc("my_guide_status");
    if (status !== "active") return { status: "error", message: "승인된 가이드만 소개를 수정할 수 있어요." };
  }

  if (fieldName === "displayName") {
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name, cohort")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile) return { status: "error", message: "회원 정보를 찾지 못했습니다." };

    if (value !== profile.display_name && profile.cohort) {
      const { data: cohort } = await supabase
        .from("cohorts")
        .select("starts_at")
        .eq("name", profile.cohort)
        .maybeSingle();

      if (cohort?.starts_at && new Date(cohort.starts_at).getTime() <= Date.now()) {
        return { status: "error", message: nicknameLockedMessage };
      }
    }
  }

  const { error } = await supabase
    .from("profiles")
    .update({ [field.column]: value, updated_at: new Date().toISOString() })
    .eq("id", user.id);

  if (error) {
    if (error.message.includes("nickname_locked")) {
      return { status: "error", message: nicknameLockedMessage };
    }
    return { status: "error", message: `${withJosa(field.label, "을", "를")} 저장하지 못했어요. 잠시 후 다시 시도해 주세요.` };
  }

  revalidatePath("/my");
  revalidatePath("/membership/members");
  revalidatePath("/membership/talk", "layout");
  if (fieldName === "displayName" || fieldName === "guideIntroduction") {
    revalidatePath("/guide");
    revalidatePath("/membership/guides");
  }
  if (fieldName === "displayName") {
    revalidatePath("/membership/community");
  }
  return { status: "success", message: `${withJosa(field.label, "을", "를")} 저장했어요.` };
}

export async function saveSessionAnswerAction(
  _previousState: FormActionState,
  formData: FormData
): Promise<FormActionState> {
  const cohortNumber = Number(textValue(formData, "cohort"));
  const week = Number(textValue(formData, "week"));
  const question = Number(textValue(formData, "question"));
  const content = textValue(formData, "content");

  if (!Number.isInteger(question) || question < 1 || question > 4 || !Number.isInteger(cohortNumber) || cohortNumber < 1 || !findSeasonWeek(cohortNumber, week)) {
    return { status: "error", message: "잘못된 요청입니다." };
  }

  const deleting = formData.get("intent") === "delete" && typeof formData.get("content") === "string" && !content;
  if (!deleting && (content.length < 2 || content.length > 2000)) {
    return { status: "error", message: "답변은 2자 이상 2000자 이하로 작성해 주세요." };
  }

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "Supabase 환경변수 설정이 필요합니다." };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return { status: "error", message: "로그인이 만료되었습니다. 다시 로그인해 주세요." };

  const { data: hasActiveMembership, error: membershipError } = await supabase.rpc("has_active_membership");
  if (membershipError) return { status: "error", message: "멤버십 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  if (hasActiveMembership !== true) return { status: "error", message: "활성 멤버십이 있어야 답변을 저장할 수 있어요." };

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("cohort")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return { status: "error", message: "회원 정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }

  if (!profile?.cohort || cohortNumberFromName(profile.cohort) !== cohortNumber) {
    return { status: "error", message: "참여 중인 기수의 토크방에만 답변을 남길 수 있어요." };
  }
  const target = {
    target_cohort: profile.cohort,
    target_question: question,
    target_week: week
  };
  const { error } = deleting
    ? await supabase.rpc("delete_my_talk_answer", target)
    : await supabase.rpc("save_talk_question_answer", { ...target, target_content: content });

  if (error) {
    if (error.message.includes("cohort_ended")) {
      return { status: "error", message: "기수가 마무리되어 답변을 남길 수 없어요." };
    }
    if (error.message.includes("week_not_open")) {
      return { status: "error", message: "아직 열리지 않은 주차예요. 공개 날짜에 다시 찾아주세요." };
    }
    return { status: "error", message: deleting
      ? "답변을 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요."
      : "답변을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }

  revalidatePath(`/membership/talk/${cohortNumber}/${week}`);
  revalidatePath("/membership/talk");
  revalidatePath("/membership");
  return { status: "success", message: deleting ? "답변을 삭제했어요." : "답변을 저장했어요." };
}

export async function logoutAction() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }

  revalidatePath("/", "layout");
  redirect("/");
}
