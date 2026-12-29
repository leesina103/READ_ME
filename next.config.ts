import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "X-Frame-Options", value: "DENY" }
    ] }, { source: "/visit-frame.html", headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "Referrer-Policy", value: "no-referrer" }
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
