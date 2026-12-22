import { notFound } from "next/navigation";
import ErrorPreview from "./ErrorPreview";

export const metadata = { title: "오류 화면 미리보기" };

export default function PreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <ErrorPreview />;
}
