import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { recruitmentLink } from "@/lib/supabase/header-state";

export async function RecruitmentLink({ className, arrow = true }: { className: string; arrow?: boolean }) {
  const { href, label } = await recruitmentLink();
  if (!href) return <button disabled title="지금은 모집 기간이 아니에요." className={className + " opacity-50"}>{label}</button>;
  return <Link href={href} className={className}>{label}{arrow && <> <ArrowRight size={16} /></>}</Link>;
}
