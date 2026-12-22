import { themeForCohort } from "@/data/cohortThemes";
import type { Theme } from "@/data/themes";

export type QuestionNote = { title: string; chapter?: string; context?: string; quote?: string; speaker?: string; intro?: string; hint?: string; prompt?: string };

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

const readingPrompt = "이번 책에서 가장 기억에 남은 대목은 어디였나요?";
const thirdWeekNotes: QuestionNote[] = [
  { title: "책에서 건진 생각" },
  {
    title: "나는 원래 이런 사람이니까",
    chapter: "《미움받을 용기》 첫 번째 밤\n인간은 끊임없이 ‘변하지 않겠다’고 결심한다",
    context: "철학자는 지금의 생활양식에 불만이 있더라도 익숙한 방식대로 살아가는 편이 마음은 더 편하다고 이야기합니다. 오래 타온 자동차가 조금 덜거덕거리더라도 어떻게 운전해야 하는지 잘 알고 있는 것처럼 말입니다.\n\n반면 새로운 삶의 방식을 선택하면 앞으로 어떤 일이 벌어질지, 그때 어떻게 대처해야 할지 알 수 없습니다. 어쩌면 지금보다 더 힘들어질지도 모릅니다.\n\n청년은 변하고 싶으면서도 변하는 것이 두렵다는 뜻이냐고 되묻습니다.",
    quote: "“변함으로써 생기는 ‘불안’을 선택할 것이냐, 변하지 않아서 따르는 ‘불만’을 선택할 것이냐.”",
    speaker: "철학자",
    intro: "오랫동안 나를 지켜봐 온 사람은 아마 나 자신일 겁니다. 어떤 일에 쉽게 마음이 움직이는지, 어떤 자리에서 유독 말수가 줄어드는지, 무엇을 시작하면 얼마쯤 지나 흥미를 잃는지도 제법 잘 알고 있습니다.\n\n그래서인지 아직 해보지 않은 일 앞에서도 내가 어떻게 행동할지 짐작이 갑니다. 지난번에도 그랬고, 그전에도 그랬으니까요.\n\n그런데 가만히 생각해 보면, 내가 나에 대해 알고 있는 것들은 대부분 어제까지의 내가 보여준 모습들입니다.",
    prompt: "“나는 원래 이런 사람이야”라는 말로 무언가를 시도하지 않거나 포기했던 적이 있나요?"
  },
  {
    title: "유독 듣고 싶었던 한마디",
    chapter: "《미움받을 용기》 세 번째 밤\n‘그 사람’의 기대를 만족시키기 위해 살지 말라",
    context: "청년은 다른 사람에게 인정받을 때 자신이 가치 있는 사람이라는 사실을 실감할 수 있다고 이야기합니다. 자신 역시 부모님께 인정받고 싶었지만 그러지 못했던 경험을 털어놓습니다.\n\n그러자 철학자는 직장에서 쓰레기를 치우는 사람을 예로 듭니다. 매일 쓰레기를 치워도 아무도 알아주지 않고 고맙다는 말조차 건네지 않는다면, 그래도 계속 쓰레기를 치우겠느냐고 묻습니다.\n\n청년은 자신이 이야기하고 싶은 것은 그런 문제가 아니라며 반박합니다.",
    quote: "“좋아하는 사람에게 인정받고 싶은 것, 가까운 사람에게 사랑받고 싶은 것, 이는 당연한 욕구라고요!”",
    speaker: "청년",
    intro: "여러 사람에게 잘했다는 말을 듣고도 어쩐지 아쉬움이 남는 날이 있습니다. 정작 그 말을 가장 듣고 싶었던 사람은 아무런 이야기가 없어서요.\n\n반대로 누군가 무심코 건넨 짧은 한마디에 그동안의 고생이 눈 녹듯 사라지는 날도 있습니다. 다른 사람들에게서 이미 여러 번 들었던 말인데도 말입니다.\n\n어쩌면 우리는 오래전부터 듣고 싶었던 말과 함께, 그 말을 해주었으면 하는 사람까지 마음속에 정해두고 있었는지도 모릅니다.",
    prompt: "여러분에게도 유독 인정받고 싶었던 사람이 있었나요? 그 사람에게 어떤 말을 듣고 싶었나요?"
  }
];

const outputNotes: QuestionNote[] = [
  {
    title: "대화가 끝나고 남은 말",
    intro: "그 자리에서 가장 크게 고개를 끄덕인 말은 곧 잊고, 선뜻 동의할 수 없었던 말은 며칠씩 생각하기도 합니다.\n\n처음에는 그 사람의 생각이 궁금했습니다. 어째서 그렇게 느꼈을까. 몇 번 되짚다 보면 이번에는 내 쪽이 궁금해집니다. 여러 이야기 가운데 유독 그 말에서 마음이 멈춘 까닭이요."
  },
  {
    title: "일상에서 실천해 본 일",
    prompt: "이번 책에서 읽은 내용이나 모임에서 나눈 이야기를 내 일상에 적용해 본 경험이 있다면 공유해 주세요.\n\n마음먹은 대로 되지 않았던 순간이나, 해보고 싶었지만 망설였던 일도 좋습니다.",
    intro: "책을 덮을 무렵에는 다음번에 꼭 다르게 해볼 수 있을 것 같습니다. 막상 익숙한 사람 앞에 서면 익숙한 말이 먼저 나옵니다. 그 말이 내 입에서 얼마나 쉽게 나오는지도 그제야 알게 됩니다.\n\n어떤 날에는 하려던 말을 잠깐 미루고 상대의 다음 말을 기다려봅니다. 마음먹었던 일이 실제로는 얼마나 어색한지, 또 그 짧은 사이에 어떤 이야기를 더 듣게 되는지는 해보기 전에는 알기 어렵습니다."
  },
  {
    title: "지금 내 생각",
    prompt: "모임 전에 작성한 사전 질문의 답변을 다시 읽어보면, 지금은 어떤 생각이 드나요?",
    intro: "지난번에 적어둔 문장은 그대로인데, 읽는 데 걸리는 시간은 그때와 다릅니다. 쉽게 썼던 말 앞에서 한참을 머뭇거리기도 하고, 망설이며 썼던 말이 이제는 꼭 내 생각처럼 느껴지기도 합니다."
  },
];

const secondWeekNotes: QuestionNote[] = [
  ...outputNotes,
  {
    title: "한 해 회고 (연말 특별 질문)",
    intro: "한 해의 일을 날짜순으로 적어보면 빈칸이 많이 남습니다. 분명 하루도 빠짐없이 살았는데, 어떤 달은 통째로 흐릿하고 어느 하루는 그날 돌아오던 길까지 선명합니다.\n\n그날 일기를 썼다면 아마 다른 일을 첫 줄에 적었을 겁니다. 한 해를 다 보내고 나서야 먼저 떠오르는 날도 있습니다."
  },
];

export function questionNotes(cohort: number, week: number): QuestionNote[] | undefined {
  if (cohort !== 1) return undefined;
  if (week === 2) return secondWeekNotes;
  if (week === 3) return thirdWeekNotes;
  if (week === 8) return [...outputNotes, { title: "두 달 전의 나, 지금의 나" }];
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
    if (cohortNumber === 1 && (week.week === 1 || week.week === 3)) {
      return {
        ...week,
        prompt: readingPrompt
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
