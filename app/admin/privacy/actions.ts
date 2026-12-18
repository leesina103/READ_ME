"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";

export async function disposeRecords(tokens: string[], checks: string[], confirmation: string) {
  const admin = await requireAdmin("/admin/privacy");
  if (!admin) return { error: "관리자 연결을 확인해 주세요." };
  const { data, error } = await admin.rpc("admin_dispose_records", {
    p_tokens: tokens, p_checks: checks, p_confirm: confirmation
  });
  if (error || data !== tokens.length) {
    const busy = error?.message.includes("worker_busy") || error?.code === "55P03";
    return { error: busy ? "다른 작업이 진행 중입니다. 잠시 후 다시 시도해 주세요." : "파기를 확인하지 못했어요. 새로고침 후 대상과 처리 이력을 확인해 주세요." };
  }
  for (const page of ["/admin/privacy", "/admin/interviews", "/admin/applications"]) revalidatePath(page);
  return { error: null };
}

export async function finishWithdrawal(id: string, revision: string, form: FormData) {
  const admin = await requireAdmin("/admin/privacy");
  if (!admin) return "관리자 연결을 확인해 주세요.";
  const { data, error } = await admin.rpc("finish_withdrawal", {
    p_id: id, p_revision: revision, p_confirm: form.get("confirm"), p_checks: form.getAll("checks").map(String)
  });
  if (error?.message.includes("worker_busy") || error?.code === "55P03") return "다른 작업이 진행 중입니다. 잠시 뒤 다시 시도해 주세요.";
  if (error || data !== true) return "탈퇴 처리를 확인하지 못했어요. 새로고침 후 신청 상태와 연결된 기록을 확인해 주세요.";
  for (const path of ["/admin/privacy", "/admin", "/admin/applications", "/membership/community"]) revalidatePath(path);
  return "";
}
