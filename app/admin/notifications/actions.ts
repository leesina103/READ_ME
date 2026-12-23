"use server";

import webpush from "web-push";
import { after } from "next/server";
import { requireAdmin } from "@/lib/admin/access";
import { notificationsTest } from "@/lib/membership/notificationMode";
import { pushKeys, validEndpoint } from "@/lib/membership/push";
import { isPushKind, pushSamples, testLink } from "@/data/pushSamples";

export async function sendTestPush(kind: string, subscription: PushSubscriptionJSON, delayed = false) {
  if (!notificationsTest || !isPushKind(kind) || !await requireAdmin("/admin/notifications")) return "denied";
  const vapidDetails = pushKeys();
  const { endpoint, keys } = subscription ?? {};
  if (!vapidDetails || !validEndpoint(endpoint) || !keys || !/^[\w-]{22}$/.test(keys.auth) || !/^[\w-]{87}$/.test(keys.p256dh)) return "invalid";
  // 테스트는 회원 기기 목록을 조회하거나 저장하지 않고 요청한 기기 한 대에만 보낸다.
  const deliver = async () => {
    try {
      await webpush.sendNotification({ endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh } },
        JSON.stringify({ body: "[테스트] " + pushSamples[kind], href: testLink(kind) + "&from=push", tag: "test-" + kind + "-" + Date.now() }),
        { vapidDetails, TTL: 300, timeout: 8000 });
      return "accepted" as const;
    } catch (e) {
      const status = (e as webpush.WebPushError).statusCode;
      console.error("운영자 테스트 푸시 실패", status);
      return status === 410 || status === 404 ? "expired" as const : "failed" as const;
    }
  };
  if (delayed === true) {
    after(async () => {
      await new Promise(resolve => setTimeout(resolve, 30_000));
      await deliver();
    });
    return "scheduled";
  }
  return deliver();
}
