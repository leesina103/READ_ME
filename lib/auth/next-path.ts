const base = "https://readme.invalid";

export function safeNextPath(value: string | null, fallback: "/my" | "/onboarding") {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  if (Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return fallback;

  // 경로를 정규화한 뒤에도 외부 주소로 해석될 수 있는 구분자를 허용하지 않습니다.
  const url = new URL(value, base);
  if (url.origin !== base || url.pathname.startsWith("//") || /%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(url.pathname)) {
    return fallback;
  }
  return value;
}
