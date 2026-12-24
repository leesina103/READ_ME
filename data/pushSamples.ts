import { pushKinds } from "./pushKinds";

export type PushKind = keyof typeof pushKinds;
export const pushSamples: Record<PushKind, string> = {
  books: "새 인생책 소개가 올라왔어요.",
  writing: "글 나눔에 새 글이 올라왔어요.",
  comment: "내 글에 새 댓글이 달렸어요.",
  question: "2회차 사전 질문이 열렸어요.",
  meeting: "내일 14:00 독서모임 · 예시 서점 · 서울시 예시로 12",
  activity: "새 소모임이 열렸어요. 주말 서점 산책",
  notice: "[공지] 이번 모임 준비물을 확인해 주세요.",
  change: "2회차 장소 변경 · 내일 14:00 · 예시 서점 2층",
  deadline: "2회차 사전 질문이 오늘 23:59에 마감돼요.",
  record: "2회차 실천 기록이 열렸어요."
};

export function isPushKind(value: unknown): value is PushKind {
  return typeof value === "string" && Object.hasOwn(pushKinds, value);
}

export function testLink(kind: PushKind) {
  return "/admin/notifications?sample=" + kind;
}
