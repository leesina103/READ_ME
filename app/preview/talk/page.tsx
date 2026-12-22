import Link from "next/link";
import { notFound } from "next/navigation";
import { TalkQuestions } from "@/components/TalkQuestions";
import { findSeasonWeek, questionNotes } from "@/data/seasonWeeks";

export const metadata = { title: "온라인 대화 미리보기" };

export default async function TalkPreview({ searchParams }: { searchParams: Promise<{ question?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const week = findSeasonWeek(1, 3);
  const notes = questionNotes(1, 3);
  const { question } = await searchParams;
  const selected = question ? Number(question) : null;
  if (!week || !notes || (selected !== null && !notes[selected - 1])) notFound();
  const questions = notes.map((note, index) => ({ question_number: index + 1, prompt: note.prompt ?? week.prompt }));

  return (
    <main className="talk-room mx-auto max-w-3xl px-6 py-14 md:py-20">
      <Link className="text-sm text-[var(--forest)] underline" href="/preview/talk">로컬 미리보기 · 사전 질문 목록</Link>
      <div className="mt-6 overflow-hidden rounded-[28px] border border-[var(--line)]">
        <header className="bg-[var(--paper)] px-6 py-5">
          <p className="text-xs font-semibold text-[var(--forest)]">1기 · 3주차 · {selected ? `질문 ${selected}/${questions.length}` : "사전 질문"}</p>
          <h1 className="mt-2 break-keep text-2xl font-semibold">{selected ? notes[selected - 1].title : week.sessionTitle}</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{week.book} · {week.author}</p>
        </header>
        <TalkQuestions cohortNumber={1} week={3} questions={questions} selected={selected} answers={[]}
          previewName="예시 회원" lockedPeerCount={0} example readOnly staffView={false} />
      </div>
    </main>
  );
}
