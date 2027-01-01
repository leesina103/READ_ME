export const ageNotice = "READ ME는 20~30대를 위한 독서 커뮤니티입니다.";
export const ageLimit = "신규 인터뷰는 연 나이 20~39세만 예약할 수 있어요.";

export function interviewAgeError(value: string) {
  const year = Number(new Intl.DateTimeFormat("en", { timeZone: "Asia/Seoul", year: "numeric" }).format(new Date()));
  const birth = Number(value);
  if (!/^\d{4}$/.test(value) || birth < 1900 || birth > year) return "출생연도를 네 자리 숫자로 확인해 주세요.";
  const age = year - birth;
  return age < 20 || age > 39 ? ageLimit : "";
}
