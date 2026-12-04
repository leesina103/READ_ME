import { themeForCohort } from "@/data/cohortThemes";
import type { Theme } from "@/data/themes";

export type QuestionNote = { title: string; quote?: string; intro?: string; hint?: string };

const firstWeekNotes: QuestionNote[] = [
  { title: "책에서 건진 생각" },
  { title: "존중받았던 순간", quote: "“인정은 시작일 뿐, 관심과 호기심으로 이어져야 한다.”" },
  { title: "배려와 간섭 사이", quote: "“누가 당신의 문제나 잘못을 바로 지적하면 당신은 잘 받아들이는가?”", intro: "“이렇게 해보면 어때?”라는 친구의 말에 막막했던 마음이 풀릴 때도 있어요. 같은 말인데도 어떤 날은 내 이야기를 조금만 더 들어줬으면 싶고요." }
];

const outputNotes = [
  { title: "대화가 끝나고 남은 말", hint: "그 말이 마음에 남은 이유나, 그 말을 듣고 더 생각해보고 싶어진 질문을 들려주세요." },
  { title: "일상에서 실천해 본 일", hint: "무엇을 어떻게 해봤는지 한 장면을 들려주세요. 해보려다 망설였다면 그때 이야기도 좋아요." },
  { title: "지금 내 생각", hint: "지금도 공감하는 부분이나, 이제는 조금 다르게 답하고 싶은 부분을 들려주세요." },
  { title: "한 해 회고 (연말 특별 질문)", hint: "큰 사건도, 평범한 하루도 좋아요. 그 장면이 왜 기억에 남았는지 들려주세요." },
];

export function questionNotes(cohort: number, week: number): QuestionNote[] | undefined {
  if (cohort !== 1) return undefined;
  return week === 1 ? firstWeekNotes : week % 2 === 0 ? outputNotes : undefined;
}

export type SeasonWeek = {
  week: number;
  type: "input" | "output";
  sessionOrder: number;
  sessionTitle: string;
  book: string;
  author: string;
  roomTitle: string;
  prompt: string;
};

// 주제의 네 세션을 사전 질문(홀수 주) / 실천 & OUTPUT(짝수 주) 여덟 주로 펼친다.
export function buildSeasonWeeks(theme: Theme): readonly SeasonWeek[] {
  return theme.sessions.flatMap((session, index) => {
    const sessionOrder = index + 1;
    const shared = {
      sessionOrder,
      sessionTitle: session.title,
      book: session.book,
      author: session.author
    };
    return [
      {
        ...shared,
        week: index * 2 + 1,
        type: "input" as const,
        roomTitle: `${session.title} · 사전 질문`,
        prompt: session.question
      },
      {
        ...shared,
        week: index * 2 + 2,
        type: "output" as const,
        roomTitle: `${session.title} 실천 & OUTPUT 세션`,
        prompt: "지난 모임에서 나눈 이야기 중, 내 일상에서 더 생각해보고 싶은 질문이나 직접 해보고 싶은 행동은 무엇인가요?\n자유롭게 이야기해 주세요."
      }
    ];
  });
}

export function seasonWeeksForCohort(cohortNumber: number) {
  return buildSeasonWeeks(themeForCohort(cohortNumber)).map((week) => {
    if (cohortNumber === 1 && week.type === "output") {
      return { ...week, prompt: "지난 모임에서 나눈 이야기 중, 집에 돌아와서도 생각난 말은 무엇이었나요?" };
    }
    if (cohortNumber === 1 && week.week === 1) {
      return {
        ...week,
        prompt: "이번 책에서 가장 기억에 남은 대목은 어디였나요?"
      };
    }
    return week;
  });
}

export function findSeasonWeek(cohortNumber: number, week: number) {
  return seasonWeeksForCohort(cohortNumber).find((item) => item.week === week) ?? null;
}

export function cohortNumberFromName(name: string) {
  const match = /^(\d+)기$/.exec(name.trim());
  return match ? Number(match[1]) : null;
}

export function cohortNameFromNumber(cohortNumber: number) {
  return `${cohortNumber}기`;
}
