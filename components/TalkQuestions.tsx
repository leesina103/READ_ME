"use client";

import { useState } from "react";
import Image from "next/image";
import remi from "@/app/icon.png";
import { questionNotes } from "@/data/seasonWeeks";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { TalkComposer } from "@/components/TalkComposer";
import { TalkAnswer } from "@/components/TalkMessages";

type Answer = { question: number; name: string; savedAt: string; content: string; mine: boolean };
type Props = {
  cohortNumber: number;
  week: number;
  questions: { question_number: number; prompt: string; is_optional?: boolean }[];
  previewName: string;
  answers: Answer[];
  selected: number | null;
  lockedPeerCount: number;
  example: boolean;
  readOnly: boolean;
  staffView: boolean;
};

export function TalkQuestions({ cohortNumber, week, questions, answers, previewName, selected, lockedPeerCount, example, readOnly, staffView }: Props) {
  const [examples, setExamples] = useState<Record<number, string>>({});
  const [reset, setReset] = useState(0);
  const required = questions.filter(q => !q.is_optional);
  const hasWritten = (number: number) => example ? Boolean(examples[number]) : answers.some(a => a.mine && a.question === number);
  const written = required.filter(q => hasWritten(q.question_number)).length;
  const path = usePathname();
  const questionUrl = (number: number) => `${path}?question=${number}${example ? "&preview=1" : ""}`;
  const index = questions.findIndex(q => q.question_number === selected);
  const question = questions[index];
  const firstWeek = cohortNumber === 1 && week === 1;
  const notes = questionNotes(cohortNumber, week);
  const note = question && notes?.[question.question_number - 1];
  const previous = questions[index - 1];
  const next = questions[index + 1];
  const responses = answers.filter(a => a.question === selected);
  const myAnswer = responses.find(a => a.mine);
  const own = example && question ? examples[question.question_number] : myAnswer?.content;
  const canRead = Boolean(own) || (staffView && !example);
  const composer = question && (example || !readOnly) && (
    <TalkComposer key={`${question.question_number}-${reset}-${Boolean(own)}`} cohortNumber={cohortNumber} week={week}
      question={question.question_number} initialContent={own || ""} hasAnswer={Boolean(own)} staffView={staffView}
      onExampleSubmit={example ? content => setExamples(prev => ({ ...prev, [question.question_number]: content })) : undefined}>
      {own && <TalkAnswer name={myAnswer?.name ?? previewName} savedAt={myAnswer?.savedAt} content={own} mine />}
    </TalkComposer>
  );

  return <section aria-label={question ? "질문 대화방" : "주차별 질문"} className="bg-[var(--paper)]">
    {example && <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 text-sm group-data-[capture=true]/talk:hidden">
      <p>운영자 예시 작성 · 새로고침하면 지워져요.</p>
      <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => {
        setExamples({}); setReset(value => value + 1);
      }}>예시 초기화</button>
    </div>}
    {!question ? <div className="p-6 max-[430px]:p-4">
      {week % 2 === 0 && <div className="mb-6 space-y-4 rounded-xl border border-[var(--line)] bg-[var(--cream)] px-5 py-4 break-keep leading-7">
        <p>책을 읽다 보면 절로 고개가 끄덕여지는 문장을 만납니다. 그렇게 공감한 말도 책을 덮고 나면 누군가의 경험으로만 남을 때가 있습니다.<br />
          그 말을 내 일상에 옮겨보면, 읽을 때는 미처 몰랐던 것이 보입니다.<br />
          그때 비로소 책에서 만난 생각이 조금씩 내 것이 됩니다.</p>
        <p>OUTPUT 세션을 마련한 건 그런 시간을 함께 갖고 싶어서입니다. 모임이 끝난 뒤에도 마음에 남은 말, 생활 속에서 한 번 해본 일, 그러고 나서 든 생각을 적어둡니다. 다음 모임은 그중 나누고 싶은 이야기 하나로 시작합니다.</p>
      </div>}
      <p className="mb-4 text-sm font-semibold text-[var(--forest)]">{required.length < questions.length && "필수 질문 "}{written} / {required.length} 작성</p>
      {questions.map(({ question_number: number, prompt, is_optional }) => {
        const done = hasWritten(number);
        const count = answers.filter(a => !a.mine && a.question === number).length;
        return <Link key={number} href={questionUrl(number)} className="flex min-h-14 cursor-pointer items-start gap-3 border-t border-[var(--line)] py-4 hover:bg-[var(--cream)]">
          <span className="font-semibold text-[var(--forest)]">{number}.</span>
          <span className="min-w-0 flex-1">{notes && <strong className="block text-[var(--forest)]">{notes[number - 1]?.title}{is_optional && " (선택)"}</strong>}
            <span className={`block whitespace-pre-line break-words ${notes ? "mt-1 leading-6" : "font-bold"}`}>{notes?.[number - 1]?.prompt ?? prompt}</span>
            <span className="mt-2 flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${done ? "border-transparent bg-[var(--sage)]/25 text-[var(--forest)]" : "border-[var(--line)] text-[var(--ink)]"}`}>
                {done && <Check size={12} aria-hidden="true" />}
                {done ? "작성 완료" : "미작성"}
              </span>
              {(done || (staffView && !example)) && !firstWeek && <small className="text-[var(--muted)]">동료 답변 {count}개</small>}
            </span></span>
          <ArrowRight size={16} aria-hidden="true" className="mt-1 shrink-0" />
        </Link>;
      })}
    </div> : <>
      {(note?.quote || note?.intro) && <div className="border-t border-[var(--line)] px-6 pt-5 pb-4 max-[430px]:px-4">
        <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--cream)] px-5 py-4">
          {note.chapter && <p className="whitespace-pre-line break-keep text-sm font-semibold leading-6 text-[var(--forest)]">{note.chapter}</p>}
          {note.context && <p className="max-w-[520px] whitespace-pre-line break-keep leading-7">{note.context}</p>}
          {note.quote && <figure className={note.context ? "border-l-2 border-[var(--sage)] pl-4" : undefined}>
            <blockquote className="break-keep font-[family-name:var(--font-serif)] leading-7">{note.quote}</blockquote>
            <figcaption className="mt-2 text-xs text-[var(--muted)]">— {note.speaker ?? "문요한, 『관계의 언어』"}</figcaption>
          </figure>}
          {note.context && <hr className="border-[var(--line)]" />}
          {note.intro && <p className="max-w-[520px] whitespace-pre-line break-keep leading-7">{note.intro}</p>}
        </div>
      </div>}
      <div className="space-y-4 bg-[var(--sage)]/35 p-6 max-[430px]:p-4">
        <div className="pb-2">
          <div className="flex items-start gap-2.5">
            <Image src={remi} alt="" width={40} height={40} className="shrink-0 rounded-full bg-[var(--paper)]" />
            <div className="min-w-0">
              <span className="text-sm font-semibold text-[var(--ink)]">리미</span>
              <h2 className="talk-question mt-1 w-fit max-w-[520px] rounded-2xl rounded-tl-sm bg-[var(--forest)] px-4 py-3 text-[17px] leading-7 font-semibold text-balance break-words whitespace-pre-line text-[var(--paper)]">{note?.prompt ?? question.prompt}</h2>
            </div>
          </div>
          {cohortNumber === 1 && week % 2 === 0 && selected === 3 && (
            <Link href={`/membership/talk/${cohortNumber}/${week - 1}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--forest)] underline underline-offset-4">
              <ArrowUpRight size={16} aria-hidden="true" />지난 사전 질문 답변 다시 보기<span className="sr-only"> (새 탭)</span>
            </Link>
          )}
          {note?.hint && <p className="mt-2 max-w-[520px] text-sm leading-6 text-[var(--muted)]">{note.hint}</p>}
        </div>
        {cohortNumber === 1 && week === 2 && selected === 4 && <p className="text-sm leading-6">1월 8·9일 모임을 시작할 때, 나누고 싶은 장면을 짧게 소개해요.</p>}
        {(!own || example) && composer}
        {canRead && responses.map((answer, i) => answer.mine && composer ? composer : <TalkAnswer key={i} {...answer} />)}
        {!canRead && lockedPeerCount > 0 && <p className="flex w-fit items-center gap-2 rounded-2xl rounded-tl-sm bg-[var(--paper)] px-4 py-3 text-sm">
          <span role="img" aria-label="잠김">🔒</span> 동료 {lockedPeerCount}명이 답했어요.
        </p>}
        {(!canRead && lockedPeerCount === 0 || canRead && !responses.some(a => !a.mine)) && <p className="text-sm text-[var(--muted)]">{own ? "아직 동료 답변이 없어요." : "아직 첫 답변을 기다리고 있어요"}</p>}
      </div>
      <div className="flex gap-3 border-t border-[var(--line)] px-5">
        {previous && <Link href={questionUrl(previous.question_number)} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-[var(--forest)]"><ArrowLeft size={15} aria-hidden="true" /> 이전 질문</Link>}
        <Link href={next ? questionUrl(next.question_number) : path + (example ? "?preview=1" : "")} className="ml-auto inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-[var(--forest)]">{next ? "다음 질문" : "질문 목록"} <ArrowRight size={15} aria-hidden="true" /></Link>
      </div>
    </>}
  </section>;
}
