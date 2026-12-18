"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, RotateCw } from "lucide-react";

export function PageNotice({ retry }: { retry?: () => void }) {
  return (
    <main className="section-shell flex min-h-[68vh] flex-col items-center justify-center gap-8 py-12 text-center min-[821px]:flex-row min-[821px]:gap-14 min-[821px]:text-left">
      <Image src="/theme-remi-life.png" alt="" width={600} height={400} priority
        sizes="(max-width: 820px) 88vw, 45vw"
        className="w-full max-w-[500px] rounded-[32px] min-[821px]:w-[45%]" />
      <div className="break-keep">
        <p className="eyebrow">{retry ? "READ ME" : "404"}</p>
        <h1 className="mt-4 font-serif text-3xl leading-snug tracking-tight min-[431px]:text-4xl">
          {retry ? "페이지를 불러오지 못했어요." : "페이지를 찾을 수 없어요."}
        </h1>
        <p className="mt-4 leading-7 text-[var(--muted)]">
          {retry ? "잠시 후 다시 시도해 주세요." : "주소가 잘못되었거나 페이지가 이동했을 수 있어요."}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3 min-[821px]:justify-start max-[430px]:flex-col">
          {retry && <button className="button button--primary" onClick={retry}><RotateCw size={16} />다시 시도하기</button>}
          <Link href="/" className={retry ? "button button--ghost" : "button button--primary"}>홈으로 돌아가기</Link>
          {!retry && <button className="button button--ghost" onClick={() => {
            if (window.history.length > 1) window.history.back();
            else window.location.replace("/");
          }}><ArrowLeft size={16} />이전 페이지로</button>}
        </div>
      </div>
    </main>
  );
}
