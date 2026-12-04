import { themeForCohort } from "@/data/cohortThemes";
import type { Theme } from "@/data/themes";

export type QuestionNote = { title: string; quote?: string; intro?: string; hint?: string };

const firstWeekNotes: QuestionNote[] = [
  { title: "책에서 건진 생각" },
  {
    title: "존중받았던 순간",
    quote: "“인정은 시작일 뿐, 관심과 호기심으로 이어져야 한다.”",
    intro: "누군가 내 말에 고개를 끄덕이면 마음이 놓입니다. 내 생각을 알아준 것 같아서요. 그런데 오래 기억에 남는 대화 가운데는 끝내 서로의 의견이 달랐던 날도 있습니다.\n\n내게는 당연해서 설명할 생각조차 못 했던 일이, 그 사람에게는 궁금했던 모양입니다. 어디서부터 이런 마음이 들었는지 찬찬히 말하는 동안, 나도 내가 왜 그토록 그 일을 마음에 두었는지 조금씩 알게 됩니다.\n\n헤어질 때에도 각자의 생각은 그대로였습니다. 다만 처음보다 내 이야기를 조금 더 들려주고 싶어졌습니다."
  },
  {
    title: "배려와 간섭 사이",
    quote: "“누가 당신의 문제나 잘못을 바로 지적하면 당신은 잘 받아들이는가?”",
    intro: "아끼는 사람이 힘들어하면 그가 겪는 시간을 조금이라도 줄여주고 싶어집니다. 내가 먼저 겪어본 일이라면 더욱 그렇습니다. 한참을 헤맨 끝에 알게 된 것을, 이 사람만큼은 처음부터 알고 가면 좋겠으니까요.\n\n다만 같은 이야기를 나누면서도 두 사람은 서로 다른 곳에 마음을 두곤 합니다. 한 사람은 이제부터 어떻게 하면 좋을지 생각하고, 한 사람은 어제의 일이 왜 그토록 서러웠는지 이제야 말해보려 합니다.\n\n그러다 문득 누군가가 아는 방법 하나가 간절해지는 날도 있습니다. 건네는 말은 비슷한데, 그 말을 기다려온 시간은 저마다 다릅니다."
  },
];

const secondWeekNotes: QuestionNote[] = [
  {
    title: "대화가 끝나고 남은 말",
    intro: "그 자리에서 가장 크게 고개를 끄덕인 말은 곧 잊고, 선뜻 동의할 수 없었던 말은 며칠씩 생각하기도 합니다.\n\n처음에는 그 사람의 생각이 궁금했습니다. 어째서 그렇게 느꼈을까. 몇 번 되짚다 보면 이번에는 내 쪽이 궁금해집니다. 여러 이야기 가운데 유독 그 말에서 마음이 멈춘 까닭이요."
  },
  {
    title: "일상에서 실천해 본 일",
    intro: "책을 덮을 무렵에는 다음번에 꼭 다르게 해볼 수 있을 것 같습니다. 막상 익숙한 사람 앞에 서면 익숙한 말이 먼저 나옵니다. 그 말이 내 입에서 얼마나 쉽게 나오는지도 그제야 알게 됩니다.\n\n어떤 날에는 하려던 말을 잠깐 미루고 상대의 다음 말을 기다려봅니다. 마음먹었던 일이 실제로는 얼마나 어색한지, 또 그 짧은 사이에 어떤 이야기를 더 듣게 되는지는 해보기 전에는 알기 어렵습니다."
  },
  {
    title: "지금 내 생각",
    intro: "지난번에 적어둔 문장은 그대로인데, 읽는 데 걸리는 시간은 그때와 다릅니다. 쉽게 썼던 말 앞에서 한참을 머뭇거리기도 하고, 망설이며 썼던 말이 이제는 꼭 내 생각처럼 느껴지기도 합니다."
  },
  {
    title: "한 해 회고 (연말 특별 질문)",
    intro: "한 해의 일을 날짜순으로 적어보면 빈칸이 많이 남습니다. 분명 하루도 빠짐없이 살았는데, 어떤 달은 통째로 흐릿하고 어느 하루는 그날 돌아오던 길까지 선명합니다.\n\n그날 일기를 썼다면 아마 다른 일을 첫 줄에 적었을 겁니다. 한 해를 다 보내고 나서야 먼저 떠오르는 날도 있습니다."
  },
];

const outputNotes = [
  { title: "대화가 끝나고 남은 말", hint: "그 말이 마음에 남은 이유나, 그 말을 듣고 더 생각해보고 싶어진 질문을 들려주세요." },
  { title: "일상에서 실천해 본 일", hint: "무엇을 어떻게 해봤는지 한 장면을 들려주세요. 해보려다 망설였다면 그때 이야기도 좋아요." },
  { title: "지금 내 생각", hint: "지금도 공감하는 부분이나, 이제는 조금 다르게 답하고 싶은 부분을 들려주세요." },
  { title: "한 해 회고 (연말 특별 질문)", hint: "큰 사건도, 평범한 하루도 좋아요. 그 장면이 왜 기억에 남았는지 들려주세요." },
];

export function questionNotes(cohort: number, week: number): QuestionNote[] | undefined {
  if (cohort !== 1) return undefined;
  if (week === 2) return secondWeekNotes;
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
