"use client";

import { useState, useTransition } from "react";
import { themeForCohort } from "@/data/cohortThemes";
import { formatSeoulDateTime, formatSeoulDayHeading, formatSeoulTime, seoulDateKey } from "@/lib/admin/format";
import { editGuideCheckItem, setGuideCheck } from "./actions";

type Meeting = { week: number; start: string; checks: Record<string, string> };
type Group = { id: string; cohort: string; name: string; guide: string | null; ended: boolean; duration: number; meetings: Meeting[] | null };

export type CheckItem = { id: number; item: string; stage: number; label: string; rounds: number[] };
const stages = ["출발 전 준비물", "시작 20분 전", "시작 10분 전", "모임 시작", "토의", "마무리"];

type ChecklistProps = { admin: boolean; today: string; items: CheckItem[] };

function ItemEditor({ items }: { items: CheckItem[] }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  function save(row: CheckItem | undefined, stage: number, label: string, remove = false) {
    if (remove && !window.confirm(`‘${label}’ 항목을 모든 모임에서 삭제할까요? 기존 체크 기록은 보존됩니다.`)) return;
    setError("");
    start(async () => {
      try {
        const message = await editGuideCheckItem(row?.id ?? null, stage, label, remove);
        if (message) setError(message);
        else setEditing(null);
      } catch {
        setError("저장 결과를 확인하지 못했어요. 새로고침 후 확인해 주세요.");
      }
    });
  }

  function form(row?: CheckItem) {
    return <form onSubmit={event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      save(row, Number(values.get("stage")), String(values.get("label")));
    }}>
      <label>단계
        <select name="stage" defaultValue={row?.stage ?? 0} className="min-h-11 rounded-xl border border-[var(--line)] px-3">
          {stages.map((title, index) => <option key={title} value={index}>{title}</option>)}
        </select>
      </label>
      <label>항목 이름<input autoFocus name="label" required maxLength={120} defaultValue={row?.label} /></label>
      <div className="flex gap-2">
        <button className="button" disabled={pending}>저장</button>
        <button type="button" className="button button-secondary" disabled={pending} onClick={() => { setEditing(null); setError(""); }}>취소</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>;
  }

  return <details className="rounded-xl border border-[var(--line)] p-4">
    <summary className="font-semibold">체크리스트 항목 관리</summary>
    <p className="mb-3 text-sm text-[var(--muted)]">모든 모임에 적용됩니다. 새 항목은 1~4회차에 공통으로 추가됩니다.</p>
    {editing === 0 ? form() : <button className="button" disabled={editing !== null || pending}
      onClick={() => { setError(""); setEditing(0); }}>항목 추가</button>}
    {editing === null && error && <p role="alert">{error}</p>}
    {stages.map((title, stage) => <div key={title} className="mt-4">
      <h4 className="rounded-lg bg-[var(--cream)] p-2 font-semibold">{title}</h4>
      {items.filter(row => row.stage === stage).map(row =>
        <div key={row.id} className="border-b border-[var(--line)] py-2">
          {row.rounds.length < 4 && <small className="text-[var(--forest)]">{row.rounds.join("·")}회차</small>}
          {editing === row.id ? form(row) : <div className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1">{row.label}</span>
            <button className="size-11 shrink-0" aria-label={row.label + " 수정"} disabled={editing !== null || pending}
              onClick={() => { setError(""); setEditing(row.id); }}>수정</button>
            <button className="size-11 shrink-0" aria-label={row.label + " 삭제"} disabled={editing !== null || pending}
              onClick={() => save(row, row.stage, row.label, true)}>삭제</button>
          </div>}
        </div>)}
    </div>)}
  </details>;
}

function GroupChecklist({ group, admin, today, items }: ChecklistProps & { group: Group }) {
  const sessions = themeForCohort(parseInt(group.cohort, 10)).sessions;
  const [week, select] = useState(admin ? undefined : group.meetings?.find(m => seoulDateKey(m.start) === today)?.week);
  const [saved, setSaved] = useState<Record<number, Meeting["checks"]>>({});
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const rounds = [1, 3, 5, 7].map((number, index) => {
    const meeting = group.meetings?.find(m => m.week === number);
    const offsets = [undefined, -20, -10, 0, group.duration === 180 ? 30 : undefined, group.duration - 20];
    const visible = items.filter(item => item.rounds.includes(index + 1));
    const sections = stages.map((title, stage) => ({
      title, offset: offsets[stage], items: visible.filter(item => item.stage === stage)
    })).filter(section => section.items.length);
    const checks = saved[number] ?? meeting?.checks ?? {};
    return { number, meeting, sections, checks, total: visible.length, count: visible.filter(row => checks[row.item]).length, session: sessions[index] };
  });
  const active = rounds.find(r => r.number === week);
  const start = active?.meeting?.start;
  const time = (offset: number) => start && formatSeoulTime(new Date(Date.parse(start) + offset * 60000).toISOString());

  async function toggle(number: number, item: string, checked: boolean, label: string) {
    const key = number + item;
    setPending(prev => new Set(prev).add(key));
    setError("");
    try {
      const result = await setGuideCheck(group.id, number, item, checked);
      if (!result.ok) throw new Error();
      setSaved(prev => ({ ...prev, [number]: {
        ...(prev[number] ?? group.meetings?.find(m => m.week === number)?.checks), [item]: result.stamp ?? ""
      } }));
    } catch {
      setError(`${(number + 1) / 2}회차 ‘${label}’ 저장을 확인하지 못했어요. 새로고침 후 다시 확인해 주세요.`);
    } finally {
      setPending(prev => { const next = new Set(prev); next.delete(key); return next; });
    }
  }

  return <div className="grid min-w-0 gap-3 border-t border-[var(--line)] pt-4">
    <h3>{group.cohort} · {group.name}{admin && ` · ${group.guide || "담당 미정"}`}{group.ended && " · 종료"}</h3>
    <div className="grid grid-cols-4 gap-2 max-[820px]:grid-cols-2 max-[430px]:gap-1">
      {rounds.map(({ number, meeting, count, total, session }, i) => (
        <button key={number} type="button" disabled={!meeting} aria-expanded={week === number}
          onClick={() => select(week === number ? undefined : number)}
          className="grid gap-1 rounded-xl border border-[var(--line)] p-3 text-left text-sm enabled:cursor-pointer aria-expanded:border-[var(--forest)] aria-expanded:bg-[var(--cream)] max-[430px]:p-2">
          <strong>{i + 1}회차 · {session?.title}</strong>
          <span>{meeting ? formatSeoulDayHeading(meeting.start) : "일정 미정"}</span>
          <span className="font-semibold text-[var(--forest)]">
            {meeting && seoulDateKey(meeting.start) === today && "오늘 · "}
            {!total ? "항목 없음" : count === total ? "✓ 완료" : count ? `${count}/${total} 완료` : "대기"}
          </span>
        </button>
      ))}
    </div>
    {error && <p role="alert">{error}</p>}
    {active && start && <div className="grid gap-4">
      <div>
        <h3>{(active.number + 1) / 2}회차 · {active.session?.book} ({active.count}/{active.total})</h3>
        <p className="text-sm">{formatSeoulDayHeading(start)} {time(0)} ~ {time(group.duration)}</p>
      </div>
      {active.sections.map(section => <div key={section.title}>
        <h4 className="rounded-lg bg-[var(--cream)] px-3 py-2 font-semibold text-[var(--forest)]">
          {section.offset !== undefined && time(section.offset) + " · "}{section.title}
        </h4>
        {section.items.map(({ item, label }) => {
          const stamp = active.checks[item];
          const saving = pending.has(active.number + item);
          return <label key={item} className="min-h-11 grid-cols-[auto_1fr] items-center border-b border-[var(--line)] px-2 py-2 cursor-default has-[:enabled]:cursor-pointer">
            <input type="checkbox" className="size-5 enabled:cursor-pointer disabled:cursor-default accent-[var(--forest)]" checked={saving ? !stamp : Boolean(stamp)}
              disabled={admin || group.ended || saving}
              onChange={e => toggle(active.number, item, e.target.checked, label)} />
            <span>{label}
              {saving && <small role="status"> 저장 중…</small>}
              {admin && stamp && <small className="block text-[var(--muted)]">{formatSeoulDateTime(stamp)} 완료</small>}
            </span>
          </label>;
        })}
      </div>)}
    </div>}
  </div>;
}

export function GuideChecklists({ groups, admin, today, items }: ChecklistProps & { groups: Group[] }) {
  return <>
    {admin && <ItemEditor items={items} />}
    {!groups.length ? <p>아직 배정된 모임이 없습니다.</p> : <p className="text-sm text-[var(--muted)]">{admin
      ? "회차를 누르면 항목별 완료 시각을 볼 수 있어요. 최신 현황은 새로고침해 주세요."
      : "회차를 눌러 준비물과 할 일을 확인하세요. 체크하면 자동 저장되고 운영자도 완료 시각을 볼 수 있어요."}</p>}
    {groups.map(group => <GroupChecklist key={group.id} group={group} admin={admin} today={today} items={items} />)}
  </>;
}
