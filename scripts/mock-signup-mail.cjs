// 가입 E2E 전용. 인증 메일은 로컬 테스트 서버에서만 받습니다.
const originalFetch = globalThis.fetch;
const target = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
if (target.hostname !== "127.0.0.1" || process.env.RESEND_API_KEY !== "local-test") throw Error("테스트 설정 확인 필요");
globalThis.fetch = (url, options) => originalFetch(
  String(url) === "https://api.resend.com/emails" ? new URL("/mail", target) : url, options
);
