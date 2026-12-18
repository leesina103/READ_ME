"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { applicationClient } from "@/lib/supabase/application";
import { sendAdminReviewEmail } from "@/lib/admin-review-email";

export async function changeWithdrawal(form: FormData) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user?.email || user.app_metadata?.role === "admin") return "회원 계정으로 다시 로그인해 주세요.";
  const cancel = form.get("cancel");
  if (cancel) {
    const result = await client.rpc("cancel_withdrawal", { p_id: cancel });
    if (result.error || result.data !== true) return "신청 상태가 바뀌었어요. 새로고침해 주세요.";
  } else {
    const password = form.get("password");
    if (typeof password !== "string" || !password)
      return "현재 비밀번호를 입력해 주세요.";
    const server = applicationClient();
    if (!server) return "신청을 접수할 수 없어요. 운영자에게 문의해 주세요.";
    const auth = await client.auth.signInWithPassword({ email: user.email, password });
    if (auth.error || auth.data.user?.id !== user.id) return "비밀번호를 확인하고 다시 시도해 주세요.";
    const { data, error } = await server.rpc("request_withdrawal", { p_user: user.id });
    if (error) return "탈퇴 신청을 확인할 수 없어요. 새로고침 후 다시 확인해 주세요.";
    if (data) {
      try {
        await sendAdminReviewEmail({
          subject: "회원 탈퇴 신청", message: "새 탈퇴 신청이 있습니다. 게시글의 개인정보와 남은 업무를 확인해 주세요.",
          details: [], path: "/admin/privacy", linkLabel: "개인정보 관리", idempotencyKey: "withdrawal-" + data
        });
      } catch { console.error("탈퇴 신청 알림 메일 발송 실패"); }
    }
  }
  revalidatePath("/my/settings");
  revalidatePath("/admin/privacy");
  revalidatePath("/admin");
  return "";
}
