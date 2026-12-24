import "server-only";
import { applicationClient } from "@/lib/supabase/application";
import webpush from "web-push";
import { notificationsLive } from "./notificationMode";

export function validEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 2048 || !/^https:\/\/(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)\/[A-Za-z0-9_:./=-]+$/.test(endpoint)) return false;
  return true;
}

export function pushKeys() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: "mailto:readmebook.kr@gmail.com" };
}

export function pushServer() {
  if (!notificationsLive) return null;
  const vapidDetails = pushKeys();
  const db = applicationClient();
  return db && vapidDetails ? { db, vapidDetails } : null;
}

type Target = webpush.PushSubscription["keys"] & { endpoint: string; event_id: string; body: string; href: string };

export async function sendMemberPush(kind: "post" | "comment" | "notice" | "activity" | "change" | "scheduled", id?: string) {
  const server = pushServer();
  if (!server) return false;
  const { db, vapidDetails } = server;
  const { data, error } = await db.rpc("claim_member_push", { p_kind: kind, p_id: id ?? null });
  if (error) {
    console.error("푸시 대상 조회 실패", error.code);
    return false;
  }
  let ok = true;
  for (let i = 0; i < data.length; i += 20) {
    await Promise.all(data.slice(i, i + 20).map(async ({ endpoint, auth, p256dh, event_id, body, href }: Target) => {
      try {
        await webpush.sendNotification({ endpoint, keys: { auth, p256dh } }, JSON.stringify({ tag: event_id, body, href }),
          { vapidDetails, TTL: kind === "scheduled" ? 43200 : 86400, timeout: 5000 });
      } catch (e) {
        const status = (e as webpush.WebPushError).statusCode;
        if (status === 404 || status === 410) {
          const result = await db.from("member_push_devices").delete().eq("endpoint", endpoint).eq("auth", auth);
          if (result.error) console.error("만료 기기 정리 실패", result.error.code);
          return;
        }
        ok = false;
        console.error("회원 푸시 전송 실패", kind, status);
        if (kind === "scheduled" && (!status || status === 429 || status >= 500)) {
          const retry = await db.rpc("release_scheduled_push", { p_endpoint: endpoint, p_event: event_id });
          if (retry.error) console.error("예약 푸시 재시도 준비 실패", retry.error.code);
        }
      }
    }));
  }
  return ok;
}
