import { formatSeoulTime } from "@/lib/admin/format";

const writtenDate = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "long", day: "numeric"
});

export function TalkAnswer({ name, content, savedAt, mine }: { name: string; content: string; savedAt?: string; mine: boolean }) {
  return <article className={mine ? "text-right" : "text-left"}>
    <span className="text-sm font-semibold text-[var(--ink)]">{name}</span>
    <div className={`mt-1 flex items-end gap-2 ${mine ? "flex-row-reverse" : ""}`}>
      <p className={`talk-answer min-w-0 max-w-[520px] whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-left ${mine ? "rounded-tr-sm bg-[var(--forest)] text-[15px] leading-7 text-[var(--cream)]" : "rounded-tl-sm bg-[var(--paper)]"}`}>{content}</p>
      {savedAt && <time dateTime={savedAt} className="shrink-0 pb-0.5 text-[11px] text-[var(--muted)]">{writtenDate.format(new Date(savedAt))} {formatSeoulTime(savedAt)}</time>}
    </div>
  </article>;
}
