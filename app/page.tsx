import type { Metadata } from "next";
import { HomePage } from "@/components/HomePage";
import { SiteData } from "@/components/StructuredData";

export const metadata: Metadata = {
  title: { absolute: "READ ME 리드미 | 서울 소규모 독서모임" },
  description: "서울에서 4~6명이 격주로 만나는 독서모임 리드미입니다. 8주 동안 책 네 권을 읽고, 책 속 질문에 각자의 경험으로 답하며 대화에서 얻은 생각을 일상에서 실천합니다.",
  alternates: { canonical: "/" },
  verification: {
    google: "_ozZ_zppaaAKP1s-mRPs_ghP1ILtdDEt4HAgzZbWbWg",
    other: {
      "msvalidate.01": "0329B6E89B1221D422E6200DF64F2DCD",
      "naver-site-verification": "51124603d90a75c8e02f71484dbd4accae7d26c0"
    }
  }
};

export default async function Home({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  return (
    <>
      <SiteData />
      <HomePage preview={(await searchParams).preview} />
    </>
  );
}
