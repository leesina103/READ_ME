"use client";

import { useState } from "react";
import { firstWeekNotes, type QuestionNote } from "@/data/seasonWeeks";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { TalkComposer } from "@/components/TalkComposer";
import { TalkOwnAnswer } from "@/components/TalkMessages";

type Answer = { question: number; name: string; content: string; mine: boolean };
type Props = {
  cohortNumber: number;
  week: number;
  questions: { question_number: number; prompt: string; is_optional?: boolean }[];
  answers: Answer[];
  selected: number | null;
  lockedPeerCount: number;
  example: boolean;
  readOnly: boolean;
  staffView: boolean;
};

const outputNotes = [
  { title: "대화가 끝나고 남은 말", hint: "그 말이 마음에 남은 이유나, 그 말을 듣고 더 생각해보고 싶어진 질문을 들려주세요." },
  { title: "일상에서 실천해 본 일", hint: "무엇을 어떻게 해봤는지 한 장면을 들려주세요. 해보려다 망설였다면 그때 이야기도 좋아요." },
  { title: "지금 내 생각", hint: "지금도 공감하는 부분이나, 이제는 조금 다르게 답하고 싶은 부분을 들려주세요." },
  { title: "한 해 회고 (연말 특별 질문)", hint: "큰 사건도, 평범한 하루도 좋아요. 그 장면이 왜 기억에 남았는지 들려주세요." },
];

export function TalkQuestions({ cohortNumber, week, questions, answers, selected, lockedPeerCount, example, readOnly, staffView }: Props) {
  const [examples, setExamples] = useState<Record<number, string>>({});
  const [reset, setReset] = useState(0);
  const required = questions.filter(q => !q.is_optional);
  const hasWritten = (number: number) => example ? Boolean(examples[number]) : answers.some(a => a.mine && a.question === number);
  const written = required.filter(q => hasWritten(q.question_number)).length;
  const path = `/membership/talk/${cohortNumber}/${week}`;
  const questionUrl = (number: number) => `${path}?question=${number}${example ? "&preview=1" : ""}`;
  const index = questions.findIndex(q => q.question_number === selected);
  const question = questions[index];
  const firstWeek = cohortNumber === 1 && week === 1;
  const chatLayout = !firstWeek || selected === 2;
  const notes = firstWeek ? firstWeekNotes : cohortNumber === 1 && week % 2 === 0 ? outputNotes : undefined;
  const note: QuestionNote | undefined = question && notes?.[question.question_number - 1];
  const next = questions[index + 1];
  const own = selected && (example ? examples[selected] : answers.find(a => a.mine && a.question === selected)?.content);
  const responses = answers.filter(a => a.question === selected);
  const canRead = Boolean(own) || (staffView && !example);
  const composer = question && (example || !readOnly) && (
    <TalkComposer key={`${question.question_number}-${reset}-${Boolean(own)}`} cohortNumber={cohortNumber} week={week}
      question={question.question_number} initialContent={own || ""} hasAnswer={Boolean(own)}
      onExampleSubmit={example ? content => setExamples(prev => ({ ...prev, [question.question_number]: content })) : undefined} />
  );

  return <section aria-label={question ? "질문 대화방" : "주차별 질문"} className="bg-[var(--paper)]">
    {example && <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 text-sm group-data-[capture=true]/talk:hidden">
      <p>운영자 예시 작성 · 새로고침하면 지워져요.</p>
      <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => {
        setExamples({}); setReset(value => value + 1);
      }}>예시 초기화</button>
    </div>}
    {!question ? <div className="p-6 max-[430px]:p-4">
      <p className="mb-4 text-sm font-semibold text-[var(--forest)]">{required.length < questions.length && "필수 질문 "}{written} / {required.length} 작성</p>
      {questions.map(({ question_number: number, prompt, is_optional }) => {
        const done = hasWritten(number);
        const count = answers.filter(a => !a.mine && a.question === number).length;
        return <Link key={number} href={questionUrl(number)} className="flex min-h-14 cursor-pointer items-start gap-3 border-t border-[var(--line)] py-4 hover:bg-[var(--cream)]">
          <span className="font-semibold text-[var(--forest)]">{number}.</span>
          <span className="min-w-0 flex-1">{notes && <strong className="block text-[var(--forest)]">{notes[number - 1]?.title}{is_optional && " (선택)"}</strong>}
            <span className={`block whitespace-pre-line break-words ${notes ? "mt-1 leading-6" : "font-bold"}`}>{prompt}</span>
            <small className="mt-1 block text-[var(--muted)]">{done ? "작성 완료" : "미작성"}{done && !firstWeek && ` · 동료 답변 ${count}개`}</small></span>
          <ArrowRight size={16} aria-hidden="true" className="mt-1 shrink-0" />
        </Link>;
      })}
    </div> : <>
      {note?.quote && <figure className="mx-6 rounded-xl border border-[var(--line)] bg-[var(--cream)] px-5 py-4 max-[430px]:mx-4">
        <blockquote className="break-keep leading-7">{note.quote}</blockquote>
        <figcaption className="mt-2 text-xs text-[var(--muted)]">— 문요한, 『관계의 언어』</figcaption>
      </figure>}
      <div className={`space-y-4 p-6 max-[430px]:p-4 ${chatLayout ? "bg-[var(--sage)]/35" : ""} ${note?.quote && chatLayout ? "mt-4" : ""}`}>
        {(!firstWeek || !note) && <p className="text-xs font-semibold text-[var(--forest)]">질문 {index + 1} / {questions.length}{note && ` · ${note.title}`}{question.is_optional && " (선택)"}</p>}
        {note?.intro && <p className="max-w-[520px] leading-7">{note.intro}</p>}
        <div>{chatLayout && <span className="text-xs text-[var(--muted)]">리미</span>}
          <h2 className={`max-w-[520px] whitespace-pre-line ${chatLayout ? "mt-1 w-fit rounded-2xl rounded-tl-sm bg-[var(--paper)] px-4 py-3 font-semibold" : "text-base font-normal leading-7"}`}>{question.prompt}</h2>
          {note?.hint && <p className="mt-2 max-w-[520px] text-sm leading-6 text-[var(--muted)]">{note.hint}</p>}</div>
        {cohortNumber === 1 && week === 2 && selected === 4 && <p className="text-sm leading-6">1월 8·9일 모임을 시작할 때, 나누고 싶은 장면을 짧게 소개해요.</p>}
        {notes && composer}
        {canRead && responses.map((a, i) => a.mine ? <TalkOwnAnswer key={i} content={a.content} /> : <div key={i}><span className="text-xs text-[var(--muted)]">{a.name}</span>
          <p className="mt-1 w-fit max-w-[520px] whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm bg-[var(--paper)] px-4 py-3">{a.content}</p></div>)}
        {example && own && <TalkOwnAnswer content={own} />}
        {!canRead && lockedPeerCount > 0 && <p className="flex w-fit items-center gap-2 rounded-2xl rounded-tl-sm bg-[var(--paper)] px-4 py-3 text-sm">
          <span role="img" aria-label="잠김">🔒</span> 동료 {lockedPeerCount}명이 답했어요.
        </p>}
        {(!canRead && lockedPeerCount === 0 || canRead && !responses.some(a => !a.mine)) && <p className="text-sm text-[var(--muted)]">{own ? "아직 동료 답변이 없어요." : "아직 첫 답변을 기다리고 있어요"}</p>}
      </div>
      {!notes && composer}
      <div className="flex justify-end border-t border-[var(--line)] px-5">
        <Link href={next ? questionUrl(next.question_number) : path + (example ? "?preview=1" : "")} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-[var(--forest)]">{next ? "다음 질문" : "질문 목록"} <ArrowRight size={15} /></Link>
      </div>
    </>}
  </section>;
}
