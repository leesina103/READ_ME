import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "X-Frame-Options", value: "DENY" }
    ] }, { source: "/interview/apply/manage/:path*", headers: [
      { key: "Referrer-Policy", value: "no-referrer" }
    ] }, ...[
      "admin", "guide", "membership", "my", "talk", "talk-check-local", "preview",
      "login", "signup", "reset-password", "auth", "onboarding", "invitation", "interview/apply"
    ].map(path => ({
      source: "/" + path + "/:path*",
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
    }))];
  }
};

export default nextConfig;
