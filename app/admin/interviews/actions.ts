"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, supabaseNotConfiguredMessage } from "@/lib/admin/access";
import { bookingManagementPath, bookingTokenPattern } from "@/lib/interview/booking";

export async function setInterviewNoShow(_previous: string, form: FormData) {
  const supabase = await requireAdmin("/admin/interviews");
  if (!supabase) return supabaseNotConfiguredMessage;
  const id = String(form.get("id"));
  const mode = form.get("mode");
  if (!bookingTokenPattern.test(id) || (mode !== "mark" && mode !== "clear")) return "예약 정보를 확인해 주세요.";
  const { error } = await supabase.rpc("admin_set_interview_no_show", { p_id: id, p_no_show: mode === "mark" });
  if (error) return "무단 불참 표시를 변경하지 못했습니다. 예약 상태를 다시 확인해 주세요.";
  revalidatePath("/admin/interviews");
  return "";
}

export async function setInterviewSlotOpen(_previous: string, formData: FormData) {
  const supabase = await requireAdmin("/admin/interviews");
  if (!supabase) return supabaseNotConfiguredMessage;
  const id = Number(formData.get("slotId"));
  const mode = formData.get("mode");
  if (!Number.isSafeInteger(id) || id <= 0 || (mode !== "open" && mode !== "close")) {
    return "변경할 시간대를 다시 선택해 주세요.";
  }
  const { data, error } = await supabase.from("interview_slots")
    .update({ is_open: mode === "open" }).eq("id", id).gt("starts_at", new Date().toISOString())
    .select("id").maybeSingle();
  if (error || !data) return "시간대를 변경하지 못했어요. 새로고침 후 다시 확인해 주세요.";
  revalidatePath("/admin/interviews");
  revalidatePath("/interview/apply");
  return mode === "open" ? "선택한 시간의 예약을 열었어요." : "선택한 시간의 예약을 닫았어요.";
}

export async function getInterviewManagementLink(applicationId: string): Promise<{ path?: string; error?: string }> {
  const supabase = await requireAdmin("/admin/interviews");
  if (!supabase) return { error: supabaseNotConfiguredMessage };
  if (!bookingTokenPattern.test(applicationId)) return { error: "예약 정보를 확인해 주세요." };
  const { data, error } = await supabase.rpc("admin_interview_management_token", { p_application_id: applicationId });
  if (error || typeof data !== "string" || !bookingTokenPattern.test(data)) {
    return { error: "관리 링크를 불러오지 못했어요. 새로고침 후 다시 시도해 주세요." };
  }
  return { path: bookingManagementPath(data) };
}
