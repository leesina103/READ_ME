"use client";

import { useState } from "react";
import { themeForCohort } from "@/data/cohortThemes";
import { formatSeoulDateTime, formatSeoulDayHeading, formatSeoulTime, seoulDateKey } from "@/lib/admin/format";
import { setGuideCheck } from "./actions";

type Meeting = { week: number; start: string; checks: Record<string, string> };
type Group = { id: string; cohort: string; name: string; guide: string | null; ended: boolean; duration: number; meetings: Meeting[] | null };

function stages(round: number, duration: number) {
  return [
    { title: "출발 전 준비물", items: {
      water: "물", snacks: "간식(사탕, 초콜릿)",
      trays: "우드 트레이(간식·펜 올려놓는 용도) 2개",
      tags: "가로형 집게 명찰 준비 · 닉네임 속지 인쇄",
      papers: "인원수에 맞춰 발제문 인쇄하고 여분 챙기기",
      pens: "펜 챙기기(여분 포함)", notes: "진행 시간표와 질문을 적은 진행자용 메모",
      charger: "휴대폰 충전기 또는 보조배터리",
      entry_time: "장소 입실 시간 확인하기",
      follow_up: "참여자 사전 답변 읽고 꼬리질문 메모하기",
      ice_prep: "아이스브레이킹 질문 정하기"
    } },
    { title: "시작 20분 전", offset: -20, items: {
      room: "테이블과 의자 정돈하기", seats: "자리마다 이름표, 발제문, 필기구 놓기",
      audio: "블루투스 스피커 연결하고 배경음악 재생 확인하기"
    } },
    { title: "시작 10분 전", offset: -10, items: {
      lighting: "물, 간식, 여분의 펜 확인하고 조명과 음악 음량 맞추기",
      tray_setup: "간식과 여분의 펜을 트레이에 담아 테이블 양쪽에 하나씩 놓기"
    } },
    { title: "모임 시작", offset: 0, items: {
      welcome: "환영 인사와 쉬는 시간, 종료 시각 안내하기",
      rules: round === 4 ? "대화 약속과 이름, 나이, 직업 등을 원하면 나눌 수 있다고 안내하기" : "닉네임 사용과 대화 약속 안내하기",
      ...(round === 1 ? { intro: "닉네임과 나를 표현하는 단어로 자기소개하기" } : { practice: "지난 모임 이후 시도해 본 일 나누기" }),
      ice: round === 1 ? "아이스브레이킹 질문 두 개 진행하기" : "아이스브레이킹 질문 하나 골라 진행하기"
    } },
    { title: "토의", offset: duration === 180 ? 30 : undefined, items: {
      first: "전반부 토의 진행하기", pause: "쉬기 전에 다시 모일 시각 알리기", second: "후반부 토의 진행하기"
    } },
    { title: "마무리", offset: duration - 20, items: {
      reflection: "새로 들은 관점과 실천할 일이나 질문을 적고 소감 나누기",
      online: "온라인 실천 기록 방법 안내하기",
      ...(round === 4 ? { thanks: "네 번의 모임을 돌아보고 감사 인사 전하기" } : { next: "다음 모임 날짜와 시간 확인하기" })
    } }
  ];
}

function GroupChecklist({ group, admin, today }: { group: Group; admin: boolean; today: string }) {
  const sessions = themeForCohort(parseInt(group.cohort, 10)).sessions;
  const [week, select] = useState(admin ? undefined : group.meetings?.find(m => seoulDateKey(m.start) === today)?.week);
  const [saved, setSaved] = useState<Record<number, Meeting["checks"]>>({});
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const rounds = [1, 3, 5, 7].map((number, index) => {
    const meeting = group.meetings?.find(m => m.week === number);
    const sections = stages(index + 1, group.duration);
    const checks = saved[number] ?? meeting?.checks ?? {};
    const items = sections.flatMap(section => Object.keys(section.items));
    return { number, meeting, sections, checks, total: items.length, count: items.filter(item => checks[item]).length, session: sessions[index] };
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
            {count === total ? "✓ 완료" : count ? `${count}/${total} 완료` : "대기"}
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
        {Object.entries(section.items).map(([item, label]) => {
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

export function GuideChecklists({ groups, admin, today }: { groups: Group[]; admin: boolean; today: string }) {
  return <>
    <p className="text-sm text-[var(--muted)]">{admin
      ? "회차를 누르면 항목별 완료 시각을 볼 수 있어요. 최신 현황은 새로고침해 주세요."
      : "회차를 눌러 준비물과 할 일을 확인하세요. 체크하면 자동 저장되고 운영자도 완료 시각을 볼 수 있어요."}</p>
    {groups.map(group => <GroupChecklist key={group.id} group={group} admin={admin} today={today} />)}
  </>;
}
