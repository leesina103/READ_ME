export const referralSources = [
  "인스타그램",
  "에브리타임",
  "지인 소개",
  "교보문고 VORA 블로그",
  "북카페 블로그",
  "그믐",
  "온오프믹스",
  "젤록",
  "기타",
  "응답하지 않음",
] as const;

export function validateReferral(sources: string[], other: string): string | null {
  if (!sources.length) return "알게 된 경로 또는 ‘응답하지 않음’을 선택해 주세요.";
  if (sources.includes("응답하지 않음") && sources.length !== 1) return "‘응답하지 않음’은 다른 경로와 함께 선택할 수 없어요.";
  if (sources.length > referralSources.length || sources.some((source) => !referralSources.some((option) => option === source))) {
    return "유입 경로를 다시 선택해 주세요.";
  }
  if (sources.includes("기타") && (other.trim().length === 0 || other.trim().length > 200)) {
    return "기타 경로를 1~200자로 작성해 주세요.";
  }
  return null;
}
