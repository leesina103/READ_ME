"use server";

import { applicationClient, takeQuota } from "@/lib/supabase/application";
import { currentMeeting } from "@/data/currentMeeting";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { formatSeoulDateTime } from "@/lib/admin/format";
import { createClient } from "@/lib/supabase/server";
import { sendAdminReviewEmail } from "@/lib/admin-review-email";
import type { Payment } from "@/lib/membership/reapply";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function saveTerms(cohort: string, _: string, form: FormData) {
  const db = await requireAdmin("/admin/cohorts");
  if (!db) return "관리자 로그인을 확인해 주세요.";
  if (cohort !== currentMeeting.nextCohort) {
    const {data,error} = await db.rpc("admin_list_cohorts");
    if (error || !data?.some((item: {name: string}) => item.name === cohort)) return "등록된 기수를 선택해 주세요.";
  }
  const fee = Number(field(form,"fee").replaceAll(",", ""));
  if (!Number.isSafeInteger(fee) || fee <= 0) return "회비를 1원 이상으로 입력해 주세요.";
  const { error } = await db.from("reapply_settings").upsert({
    ...Object.fromEntries(["opens","closes","bank","account","holder","refund"].map(k => [k,field(form,k)])),
    // 기존 필수 열은 마감일로 채우고 실제 입금 기한은 문자로 개별 안내합니다.
    deadline: field(form,"closes"),
    cohort, fee
  });
  if (error) return "저장하지 못했어요. 모집 시작일과 마감일 순서, 회비와 계좌를 확인해 주세요.";
  revalidatePath("/", "layout");
  return "모집 설정을 저장했습니다.";
}

export async function signupReapply(_: string, form: FormData) {
  const cohort = field(form,"cohort");
  const phone = field(form,"phone").replace(/[- ]/g,"");
  if (cohort !== currentMeeting.nextCohort || !/^01[016789][0-9]{7,8}$/.test(phone)) return "문자를 받을 휴대폰 번호를 확인해 주세요.";
  const db = await createClient();
  const {data,error} = await db.rpc("signup_reapply",{p_cohort:cohort,p_phone:phone});
  if (error || !data) return "신청하지 못했어요. 로그인 상태와 모집 기간을 확인해 주세요.";
  if (!data.duplicate) {
    try {
      await sendAdminReviewEmail({
        recipient: process.env.REAPPLY_ADMIN_EMAIL?.trim() || "readmebook.kr@gmail.com",
        subject: cohort + " 재참여 신청 · " + data.name,
        message: "입금 대기 중입니다. 참여 현황에서 안내 문자를 복사해 보내 주세요.",
        details: [data.name,formatSeoulDateTime(data.signed_at),"회비 " + data.fee.toLocaleString("ko-KR") + "원"],
        path: `/admin/applications?tab=payments&payment=${data.id}`, linkLabel: "입금 안내 문자 확인", idempotencyKey: "signup-" + data.id
      });
    } catch { console.error("재참여 신청 저장 완료 · 운영자 알림 실패"); }
  }
  revalidatePath("/", "layout");
  return "";
}

export async function reportPayment(_: string, form: FormData) {
  const db = await createClient();
  const args = {
    p_cohort: field(form,"cohort"), p_payer: field(form,"payer"), p_fee: Number(form.get("fee")), p_account: field(form,"account")
  };
  if (!args.p_payer || args.p_payer.length > 50 || args.p_cohort !== currentMeeting.nextCohort) return "입금자명과 기수를 확인해 주세요.";
  const guest = form.has("name");
  let result;
  if (guest) {
    const name = field(form,"name");
    const request = field(form,"request");
    if (name.length < 2 || name.length > 30 || !request || !form.has("consent")) return "이름과 개인정보 수집 동의를 확인해 주세요.";
    const admin = applicationClient();
    if (!admin || !await takeQuota(admin,"membership")) return "요청을 처리할 수 없어요. 잠시 후 다시 시도해 주세요.";
    result = await admin.rpc("report_guest_payment", { ...args, p_name: name, p_request: request });
  } else {
    result = await db.rpc("report_reapply", args);
  }
  const { data, error } = result;
  if (error || !data) return "접수 여부와 입금 정보를 확인해 주세요. 기존 회원은 로그인 후 요청해 주세요.";
  const row = data as Payment;
  try {
    await sendAdminReviewEmail({
      recipient: process.env.REAPPLY_ADMIN_EMAIL?.trim() || "readmebook.kr@gmail.com",
      subject: row.cohort + " " + (guest ? "신규" : "재참여") + " 입금 확인 요청 · " + row.name,
      message: "계좌 입금 내역과 아래 요청을 대조한 뒤 입금을 확인해 주세요.",
      details: [row.name + " · " + row.source + " → " + row.cohort, "입금자명 " + row.payer, "회비 " + row.fee.toLocaleString("ko-KR") + "원", formatSeoulDateTime(row.requested_at)],
      path: `/admin/applications?tab=payments&payment=${row.id}`, linkLabel: "입금 확인하러 가기", idempotencyKey: "payment-" + row.id
    });
  } catch { console.error("재참여 입금 요청 저장 완료 · 운영자 알림 실패"); }
  revalidatePath("/", "layout");
  return "입금 확인 요청을 접수했어요.";
}

export async function managePayment(_: string, form: FormData) {
  const db = await requireAdmin("/admin/applications?tab=payments");
  if (!db) return "관리자 로그인을 확인해 주세요.";
  const action = field(form,"operation");
  if (!["confirm","undo","note"].includes(action)) return "처리할 작업을 선택해 주세요.";
  const { data, error } = await db.rpc("admin_reapply", {
    p_id: field(form,"id"), p_action: action,
    p_note: action === "note" ? field(form,"note") : null
  });
  const row = data?.[0] as Payment | undefined;
  if (error || !row) return "처리하지 못했습니다. 새로고침 후 상태를 확인해 주세요.";
  revalidatePath("/", "layout");
  if (action === "note") return "메모를 저장했습니다.";
  if (action === "undo") return "입금 확인을 취소했습니다. 이전 전용 링크로는 신청할 수 없습니다.";
  return "입금을 확인했습니다. 신청서 링크를 복사해 문자로 보내 주세요.";
}
