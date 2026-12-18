import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";

export function applicationClient() {
  const config = getSupabaseConfig();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!config || !key) return null;
  return createClient(config.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function takeQuota(
  client: NonNullable<ReturnType<typeof applicationClient>>,
  scope: "interview" | "membership" | "alimtalk",
  phone?: string
) {
  // Vercel이 덮어쓰는 IP만 사용합니다. 로컬 개발 요청은 한 주소로 묶습니다.
  const ip = scope === "alimtalk" ? null : process.env.VERCEL === "1"
    ? (await headers()).get("x-vercel-forwarded-for")?.trim()
    : process.env.NODE_ENV === "development" ? "127.0.0.1" : null;
  const subject = scope === "alimtalk" ? phone?.replace(/\D/g, "") : ip && isIP(ip) ? ip : null;
  if (!subject) return null;
  const hash = createHmac("sha256", process.env.SUPABASE_SECRET_KEY!.trim())
    .update(scope + ":" + subject).digest("hex");
  const { data, error } = await client.rpc("take_application_quota", { p_scope: scope, p_hash: hash });
  return !error && typeof data === "boolean" ? data : null;
}
