import { siteUrl } from "@/lib/siteUrl";

export function authCallbackUrl(next: string) {
  return `${siteUrl}/auth/callback?next=${next}`;
}
