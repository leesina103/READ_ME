import Link from "next/link";
import { after } from "next/server";
import { sendMemberPush } from "@/lib/membership/push";
import { notFound, redirect } from "next/navigation";
import { notificationsLive } from "@/lib/membership/notificationMode";
import { requireAdmin } from "@/lib/admin/access";
import { formatSeoulDateTime } from "@/lib/admin/format";

const path = "/admin/notices";

async function save(form: FormData) {
  "use server";
  if (!notificationsLive) notFound();
  const db = await requireAdmin(path);
  if (!db) redirect(path + "?error=1");
  const id = String(form.get("remove") ?? "");
  const table = db.from("member_notices");
  const { error, data } = id ? await table.delete().eq("id", id) : await table.insert({
    title: String(form.get("title") ?? "").trim(), body: String(form.get("body") ?? "").trim()
  }).select("id").single();
  if (!id && !error && data) after(async () => { await sendMemberPush("notice", data.id); });
  redirect(path + (error ? "?error=1" : id ? "?removed=1" : "?saved=1"));
}

export default async function Notices({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (!notificationsLive) notFound();
  const db = await requireAdmin(path);
  const result = await db?.from("member_notices").select("*").order("created_at", { ascending: false });
  const status = await searchParams;
  return <main className="section section-shell max-w-3xl">
    <Link href="/admin">← 운영자 공간</Link>
    <h1 className="my-5 text-3xl">회원 공지</h1>
    <p>전체 활성 회원의 알림에 30일간 표시돼요. 공지 알림을 켠 기기에는 제목이 바로 전송되며 잠금 화면에도 보일 수 있어요.</p>
    {!result || result.error || status.error ? <p role="alert">공지 처리에 실패했어요. 잠시 후 다시 시도해 주세요.</p> :
      <p role="status">{status.saved ? "공지를 올렸습니다." : status.removed ? "공지를 삭제했습니다." : ""}</p>}
    <form action={save} className="my-8 grid gap-4">
      <label>제목<input className="block w-full rounded-xl border p-3" name="title" required maxLength={100} /></label>
      <label>내용<textarea className="block w-full rounded-xl border p-3" name="body" rows={6} required maxLength={3000} /></label>
      <button className="button button--primary" disabled={!result || !!result.error}>전체 회원에게 공지 올리기</button>
    </form>
    {result?.data?.map(n => <article key={n.id} className="border-t py-6 [overflow-wrap:anywhere]">
      <small>{formatSeoulDateTime(n.created_at)}</small><h2 className="font-bold">{n.title}</h2>
      <p className="my-3 whitespace-pre-wrap">{n.body}</p>
      <details><summary>공지 삭제</summary><form action={save}><button className="button" name="remove" value={n.id}>회원 알림에서도 삭제하기</button></form></details>
    </article>)}
  </main>;
}
