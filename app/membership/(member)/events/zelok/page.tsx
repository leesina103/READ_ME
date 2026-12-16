import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { themeForCohort } from "@/data/cohortThemes";
import { requireActiveMembership } from "@/lib/membership/access";

export const metadata: Metadata = {
  title: "젤록 독서 기록 이벤트",
  robots: { index: false, follow: false }
};

export default async function ZelokEventPage() {
  const member = await requireActiveMembership();
  if (member.cohortNumber !== 1) notFound();

  return (
    <main className="mx-auto max-w-3xl px-5 py-12 md:py-20">
      <Link href="/membership" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--muted)]">
        <ArrowLeft size={15} /> 멤버십 홈으로
      </Link>
      <article className="mt-6 overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--paper)]">
        <header className="bg-[var(--forest)] px-6 py-9 text-[var(--cream)] sm:px-10">
          <p className="text-xs font-bold tracking-[.14em]">READ ME × 젤록</p>
          <h1 className="mt-4 font-serif text-3xl font-medium sm:text-4xl">젤록 독서 기록 이벤트</h1>
          <p className="mt-4 leading-7">책을 읽다가 떠오른 생각을 젤록에 남겨보세요.</p>
        </header>
        <div className="p-6 sm:p-10">
          <h2 className="text-xl font-semibold">어떤 책으로 참여하나요?</h2>
          <p className="mt-3 leading-7">아래 1기 토의 도서 중 한 권을 읽고 젤록에 독서 기록을 한 번 남기면, 책 한 권당 <strong>5,000원</strong>을 드려요.</p>
          <ul className="mt-3 list-disc pl-5 leading-7">
            {themeForCohort(1).sessions.map(({ book }) => <li key={book}>{book}</li>)}
          </ul>
          <p className="mt-5 rounded-xl bg-[color-mix(in_srgb,var(--sage)_22%,var(--paper))] px-4 py-3 leading-7 text-[var(--forest)]">
            <strong>참여 기간 :</strong> READ ME 1기 시작일부터 종료일까지
          </p>
          <section className="mt-8 border-t border-[var(--line)] pt-8">
            <h2 className="text-xl font-semibold">『관계의 언어』를 읽다가 적어본 기록입니다.</h2>
            <figure className="mt-6">
              <figcaption className="font-semibold">[예시]</figcaption>
              <Image src="/zelok-relationship-reading-record.png" alt="젤록에서 READ ME가 『관계의 언어』에 남긴 독서 기록 화면" width={635} height={824} unoptimized className="mt-3 h-auto max-w-full rounded-2xl border border-[var(--line)]" />
            </figure>
            <details className="mt-4 rounded-2xl bg-[var(--cream)] px-5 leading-8">
              <summary className="cursor-pointer py-3 font-semibold">글자로 읽기</summary>
              <div className="space-y-4 pb-5">
                <h3 className="font-serif text-xl font-semibold">같은 일을 겪어봤으면 그 사람 마음도 알 수 있을까?</h3>
                <p>『관계의 언어』를 읽으면서 누군가를 이해하려면 뭐가 필요할까 생각해봤다.</p>
                <p>처음 떠오른 건 경험이었다. 나도 비슷한 일을 겪어봤으면 그때 내가 어땠는지 떠올려볼 수 있으니까.</p>
                <p>근데 쓰다 보니 조금 걸렸다. 내가 떠올린 건 어디까지나 그때 내 마음인데, 그걸로 상대 마음까지 안다고 할 수 있을까?</p>
                <p>다음에 누가 자기 얘기를 해줄 때 “나도 겪어봐서 알아”라는 말이 나오려고 하면, 내 경험으로 온전히 안다고 판단하지 않고, 잠깐 멈추고 그 뒷얘기를 조금 더 들어봐야겠다.</p>
              </div>
            </details>
            <p className="mt-6 break-keep leading-7">
              젤록에 독서 기록을 남긴 뒤 <strong>기록 화면을 캡처해 운영자에게 보내주세요.</strong>
              <br />
              캡처를 확인한 뒤 참여 횟수에 반영해 드려요. 책마다 한 번씩, 최대 4회까지 참여할 수 있어요.
            </p>
            <a href="https://www.zelok.social/explore" className="button button--primary mt-5 w-full min-[821px]:w-auto">젤록에 글 쓰러 가기</a>
          </section>
        </div>
      </article>
    </main>
  );
}
