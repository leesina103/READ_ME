"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { guideSession } from "@/lib/guide/access";

const resourcesPath = "/guide/resources";

export async function editGuideCheckItem(id: number | null, stage: number, label: string, remove: boolean) {
  const admin = await requireAdmin(resourcesPath);
  if (!admin || typeof remove !== "boolean" || (id !== null && !Number.isSafeInteger(id)) || (remove && !id))
    return "항목을 확인해 주세요.";
  if (!Number.isInteger(stage) || stage < 0 || stage > 5 || typeof label !== "string" || !label.trim() || label.length > 120)
    return "단계와 항목 이름을 확인해 주세요. 이름은 120자까지 입력할 수 있어요.";
  const { error } = await admin.rpc("edit_guide_check_item", {
    p_id: id, p_stage: stage, p_label: label.trim(), p_remove: remove
  });
  if (error?.code === "23505") return "이 단계에 같은 이름의 항목이 있어요.";
  if (error) return "변경하지 못했습니다. 새로고침 후 다시 확인해 주세요.";
  revalidatePath(resourcesPath);
  return "";
}

export async function setGuideCheck(group: string, week: number, item: string, checked: boolean) {
  const { supabase } = await guideSession();
  const { data, error } = await supabase.rpc("set_guide_check", {
    p_group: group, p_week: week, p_item: item, p_checked: checked
  });
  return { ok: !error, stamp: data as string | null };
}

export async function registerGuideResource(_state: { message: string }, form: FormData) {
  const supabase = await requireAdmin(resourcesPath);
  if (!supabase) return { message: "데이터베이스 연결을 확인해 주세요." };

  const title = String(form.get("title") ?? "").trim();
  const scope = String(form.get("scope") ?? "");
  const meeting = /^([1-4]):(.+)$/.exec(scope);
  if (!title || title.length > 120) return { message: "제목을 120자 이내로 입력해 주세요." };
  if (scope !== "common" && !meeting) return { message: "자료를 보여줄 회차를 선택해 주세요." };

  const rawUrl = String(form.get("url") ?? "").trim();
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { message: "https://로 시작하는 자료 링크를 입력해 주세요." };
  }
  if (!rawUrl.startsWith("https://") || url.protocol !== "https:" || !url.hostname ||
      url.username || url.password || url.href.length > 2048) {
    return { message: "https://로 시작하는 2,048자 이내의 자료 링크를 입력해 주세요." };
  }

  const { error } = await supabase.from("guide_resource_links").insert({
    title,
    url: url.href,
    cohort: meeting?.[2] ?? null,
    round: meeting ? Number(meeting[1]) : null
  });
  if (error?.code === "23505") return { message: "이 회차에 이미 등록된 링크입니다." };
  if (error) return { message: "자료를 등록하지 못했습니다. 기수와 링크를 확인하고 다시 시도해 주세요." };

  revalidatePath(resourcesPath);
  return { message: "자료 링크를 등록했습니다." };
}

export async function removeGuideResource(_previous: string, form: FormData) {
  const admin = await requireAdmin(resourcesPath);
  const id = String(form.get("id") ?? "");
  if (!admin || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return "자료 정보를 확인해 주세요.";
  const { error } = await admin.from("guide_resource_links").delete().eq("id", id).select("id").single();
  if (error) return "링크를 삭제하지 못했습니다. 새로고침 후 다시 확인해 주세요.";
  revalidatePath(resourcesPath);
  return "";
}
