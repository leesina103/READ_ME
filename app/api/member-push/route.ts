import { sendMemberPush } from "@/lib/membership/push";
import { notificationsLive } from "@/lib/membership/notificationMode";

export async function POST(request: Request) {
  if (!notificationsLive) return new Response(null, { status: 404 });
  const secret = process.env.MEMBER_PUSH_CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret) {
    return new Response(null, { status: 401 });
  }
  return new Response(null, { status: await sendMemberPush("scheduled") ? 204 : 503 });
}
