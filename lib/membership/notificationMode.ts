import "server-only";

// 명시적으로 정식 운영을 선택하기 전에는 회원 알림과 예약 발송을 차단한다.
export const notificationsLive = process.env.MEMBER_NOTIFICATIONS_MODE === "live";
export const notificationsTest = process.env.MEMBER_NOTIFICATIONS_MODE === "test";
