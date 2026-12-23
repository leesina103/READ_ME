"use server";

import { createClient } from "@/lib/supabase/server";
import { pushServer, validEndpoint } from "@/lib/membership/push";
import { pushKinds } from "@/data/pushKinds";
import { notificationsLive } from "@/lib/membership/notificationMode";

export type MemberNotification = {
  item: string; title: string; detail: string; href: string | null; posted_at: string; seen: boolean;
};

export async function notifications(read: string[] = []) {
  if (!notificationsLive) return null;
  if (!Array.isArray(read) || read.some(k => typeof k !== "string" || k.length > 150)) return null;
  const db = await createClient();
  const { data, error } = await db.rpc("member_notifications", { p_read: read });
  if (error) return null;
  return { items: data as MemberNotification[], key: pushServer()?.vapidDetails.publicKey ?? null };
}

export async function pushGuideAccount() {
  if (!notificationsLive) return null;
  const db = await createClient();
  const { data } = await db.rpc("push_guide_account");
  return typeof data === "string" ? data : null;
}

export async function pushDevice(action: "check" | "enable" | "disable" | "update", subscription: PushSubscriptionJSON, muted: string[] = []): Promise<string[] | null | false> {
  const server = pushServer();
  if (!server) return null;
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user || (await client.rpc("has_active_membership")).data !== true) return null;
  const { endpoint, keys } = subscription;
  // 허용된 브라우저 푸시 서비스로만 요청한다.
  if (!validEndpoint(endpoint)) return null;
  const devices = server.db.from("member_push_devices");
  if (action === "check") {
    const { data, error } = await devices.select("muted").eq("endpoint", endpoint).eq("user_id", user.id).maybeSingle();
    return error ? null : data?.muted ?? false;
  }
  if (action === "disable") {
    const { error } = await devices.delete().eq("endpoint", endpoint).eq("user_id", user.id);
    return error ? null : false;
  }
  if (action === "update") {
    if (!Array.isArray(muted) || muted.length > Object.keys(pushKinds).length || muted.some(k => typeof k !== "string" || !Object.hasOwn(pushKinds,k))) return null;
    const { error } = await devices.update({ muted }).eq("endpoint", endpoint).eq("user_id", user.id).select("muted").single();
    return error ? null : muted;
  }
  if (action !== "enable" || !keys || !/^[\w-]{22}$/.test(keys.auth) || !/^[\w-]{87}$/.test(keys.p256dh)) return null;
  const { error } = await devices.upsert({ endpoint, auth: keys.auth, p256dh: keys.p256dh, user_id: user.id, muted: [], enabled_at: new Date().toISOString() });
  return error ? null : [];
}
