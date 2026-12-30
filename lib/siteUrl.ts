export const productionSite = "https://readmebook.kr";
export const legacySite = "https://read-me-two-black.vercel.app";

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "")
  || (process.env.VERCEL_ENV === "production" ? productionSite
    : process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
