import type { Metadata } from "next";
import { HomePage } from "@/components/HomePage";

export const metadata: Metadata = {
  alternates: { canonical: "/" }
};

export default async function Home({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  return <HomePage preview={(await searchParams).preview} />;
}
