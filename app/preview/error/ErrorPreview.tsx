"use client";

import { useRouter } from "next/navigation";
import ErrorPage from "@/app/error";

export default function ErrorPreview() {
  const router = useRouter();
  return <ErrorPage reset={() => router.replace("/")} />;
}
