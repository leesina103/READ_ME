"use client";

import { formatSeoulDateTime } from "@/lib/admin/format";
import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { manageTalkGroup } from "@/app/admin/cohorts/group-actions";
import type { TalkFormState } from "@/lib/membership/talkDeadlines";
import { inputClassName } from "@/components/FormField";
import { deadlineText, parseSeoulInput, seoulInput, talkDueAt, type TalkGroup, type TalkMeeting, type TalkMember } from "@/lib/membership/talkDeadlines";

const initial: TalkFormState = { status: "idle", message: "" };
const weeks = [1, 3, 5, 7];

function GroupForm({ cohort, operation, groupId = "", children, label, compact = false, disabled = false }: {
  cohort: string; operation: string; groupId?: string; children?: ReactNode; label: string; compact?: boolean; disabled?: boolean;
}) {
  const [state, action, pending] = useActionState(manageTalkGroup, initial);
  return <form action={action} onSubmit={(event) => {
    if (operation === "delete" && !window.confirm("이 그룹과 등록된 모임 일정을 삭제할까요? 삭제한 일정은 복구할 수 없으며, 작성된 답변은 유지됩니다.")) event.preventDefault();
  }} className="grid min-w-0 gap-3">
    <input type="hidden" name="cohort" value={cohort} />
    <input type="hidden" name="operation" value={operation} />
    {operation !== "assign" && <input type="hidden" name="groupId" value={groupId} />}
    {children}
    <button className={compact ? "min-h-11 rounded-full border border-[var(--line)] px-4 text-sm font-semibold text-[var(--muted)] disabled:cursor-not-allowed disabled:opacity-40" : "button button--primary justify-self-start disabled:opacity-50 max-[430px]:w-full"} disabled={pending || disabled} title={disabled ? "회원을 다른 그룹으로 옮긴 뒤 삭제해주세요." : undefined}>{pending ? "처리 중..." : label}</button>
    {state.message && (state.status === "error" ? <div role="alert" className="admin-form-error">
      <CircleAlert size={20} aria-hidden="true" />
      <div><p className="admin-form-error__title">{operation === "save" ? "저장하지 못했어요" : "처리하지 못했어요"}</p><p>{state.message}</p></div>
    </div> : <p role="status" className="text-sm leading-6">{state.message}</p>)}
  </form>;
}

function GroupEditor({ group, meetings }: { group: TalkGroup; meetings: TalkMeeting[] }) {
  const [dates, setDates] = useState(() => weeks.map((week) => {
    const meeting = meetings.find((item) => item.group_id === group.id && item.week_number === week);
    return meeting ? seoulInput(meeting.starts_at) : "";
  }));
  function repeatFirst() {
    const first = parseSeoulInput(dates[0]);
    if (!first) return;
    setDates(weeks.map((_, index) => seoulInput(new Date(Date.parse(first) + index * 14 * 86_400_000).toISOString())));
  }
  return <GroupForm cohort={group.cohort} operation="save" groupId={group.id} label="모임 정보 저장">
    <h4 className="font-semibold">모임 장소와 시간</h4>
    <div className="grid grid-cols-2 gap-4 max-[820px]:grid-cols-1">
      <label className="text-sm">기본 지역<input name="venue" defaultValue={group.venue} required maxLength={200} className={inputClassName()} /></label>
      <label className="text-sm">회차별 소요 시간 · 분<input type="number" name="durationMinutes" defaultValue={group.duration_minutes} required min={30} max={480} className={inputClassName()} /></label>
    </div>
    <h4 className="mt-3 font-semibold">모임 일정</h4>
    <div className="grid grid-cols-2 gap-4 max-[820px]:grid-cols-1">
      {weeks.map((week, index) => {
        const meeting = parseSeoulInput(dates[index]);
        const due = talkDueAt(week, meeting);
        const outputDue = talkDueAt(week + 1, meeting, group.cohort);
        return <label key={week} className="min-w-0 text-sm font-medium">{week}주차 모임 · 한국 시간
          <input type="datetime-local" name={`week${week}`} required className={`${inputClassName()} min-w-0 max-w-full`} value={dates[index]}
            onChange={(event) => setDates((previous) => previous.map((value, i) => i === index ? event.target.value : value))} />
          <span className="mt-2 block text-xs font-normal leading-5 text-[var(--muted)]">{due ? `사전 질문: ${deadlineText(due)}` : "모임일을 정하면 작성 날짜가 표시됩니다."}</span>
          {outputDue && <span className="mt-1 block text-xs font-normal leading-5 text-[var(--muted)]">{week + 1}주차 실천 &amp; OUTPUT: {deadlineText(outputDue)}</span>}
        </label>;
      })}
    </div>
    <button type="button" className="min-h-11 justify-self-start text-sm font-semibold text-[var(--forest)] underline underline-offset-4" onClick={repeatFirst} disabled={!parseSeoulInput(dates[0])}>1주차 기준으로 2주 간격 채우기</button>
    <p className="text-xs leading-6 text-[var(--muted)]">자동으로 채운 뒤 특정 주차만 바꿀 수 있어요. 1주차 질문은 첫 모임 14일 전 0시에 열려요. 매 모임 다음 날 0시에 실천 기록이 열리고, 다음 회차가 있으면 그 사전 질문도 함께 열려요.</p>
    <label className="flex items-start gap-3 text-sm leading-6"><input type="checkbox" name="applicationOpen" defaultChecked={group.application_open} className="mt-1 accent-[var(--forest)]" />가입 신청서에서 이 모임 선택 허용</label>
    <p className="text-xs leading-6 text-[var(--muted)]">안내와 일정을 함께 저장합니다. 확정 정원은 가입 대기자를 포함해 6명입니다. 신청 후 일정이나 가이드가 바뀌면 신청자에게 별도로 안내해주세요.</p>
  </GroupForm>;
}

export function TalkGroupManager({ availableGuides, guideLoadError, cohort, groups, meetings, members, ended }: {
  availableGuides: { id: string; name: string; nickname: string }[]; guideLoadError: boolean;
  cohort: string; groups: TalkGroup[]; meetings: TalkMeeting[]; members: TalkMember[]; ended: boolean;
}) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  return <section className="mt-6 rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-6 max-[430px]:p-4">
    <h3 className="text-xl font-semibold">{cohort} 그룹과 작성 일정</h3>
    <p className="mt-2 text-sm leading-7 text-[var(--muted)]">장소와 네 번의 일정을 등록한 뒤 신청 접수를 켜주세요. 담당 가이드는 그룹을 만들 때 선택하거나 <Link href="/admin/roles" className="underline">가이드 권한 관리에서 배정</Link>해 주세요. 신청서에는 일정과 가이드 닉네임이 표시됩니다. 가입 신청을 승인하면 신청자가 고른 모임으로 연결됩니다. 같은 시간에도 여러 그룹을 열 수 있고, 그룹 이름은 운영자에게만 표시합니다.</p>
    {ended ? <p className="mt-5 text-sm text-[var(--muted)]">종료된 기수의 그룹 배정과 일정은 변경할 수 없어요.</p> : <>
      <details className="mt-6 border-t border-[var(--line)] pt-5">
        <summary className="min-h-11 cursor-pointer font-semibold">+ 그룹 추가</summary>
        <GroupForm cohort={cohort} operation="create" label="그룹 만들기">
          <label className="text-sm">새 그룹 이름<input name="name" maxLength={40} required placeholder="예: 토요일 오후 그룹" className={inputClassName()} /></label>
          <label className="text-sm">담당 가이드<select name="guideId" className={inputClassName()} defaultValue="">
            <option value="">나중에 배정</option>
            {availableGuides.map(guide => <option key={guide.id} value={guide.id}>{guide.nickname} · {guide.name}</option>)}
          </select></label>
          {guideLoadError && <p role="alert">가이드 목록을 불러오지 못했어요.</p>}
        </GroupForm>
      </details>
      <details className="mt-7">
        <summary className="min-h-11 cursor-pointer font-semibold">회원 배정 · 미배정 {members.filter((member) => !member.group_id).length}명</summary>
        {members.length === 0 && <p className="mt-3 text-sm text-[var(--muted)]">가입을 완료한 현재 기수 회원이 없습니다.</p>}
        <div className="mt-4 grid grid-cols-2 gap-4 max-[820px]:grid-cols-1">{members.map((member) => <div key={member.user_id} className="min-w-0 rounded-2xl border border-[var(--line)] p-4">
          <GroupForm cohort={cohort} operation="assign" label="배정 저장">
            <input type="hidden" name="userId" value={member.user_id} />
            <p className="font-semibold">{member.display_name}</p>
            <label className="text-sm">배정 그룹<select name="groupId" className={inputClassName()} defaultValue={member.group_id ?? ""} key={member.group_id ?? "unassigned"}>
              <option value="">미배정</option>
              {groups.map((group) => <option value={group.id} key={group.id}>{group.name} ({group.reserved_count}/6명 확정)</option>)}
            </select></label>
          </GroupForm>
        </div>)}</div>
      </details>
    </>}
    {groups.map((group) => {
      const memberCount = members.filter((member) => member.group_id === group.id).length;
      const expanded = Boolean(expandedGroups[group.id]);
      return <div key={group.id} className="mt-5 border-t border-[var(--line)] pt-5">
        <div className="flex items-start justify-between gap-3">
          <button type="button" aria-expanded={expanded} aria-controls={`group-panel-${group.id}`} className="min-h-11 min-w-0 flex-1 break-words text-left font-semibold" onClick={() => setExpandedGroups((previous) => ({ ...previous, [group.id]: !previous[group.id] }))}>
            <span aria-hidden="true">{expanded ? "▾" : "▸"} </span>{group.name} · {group.reserved_count}/6명 확정{group.reserved_count > memberCount ? ` · 가입·전환 대기 ${group.reserved_count - memberCount}명` : ""}
          </button>
          {!ended && <div className="max-w-[45%] shrink-0"><GroupForm cohort={cohort} operation="delete" groupId={group.id} label="삭제" compact disabled={group.reserved_count > 0} /></div>}
        </div>
        <div id={`group-panel-${group.id}`} hidden={!expanded}>
        {!ended && <div className="mt-4 grid gap-6">
          <GroupForm cohort={cohort} operation="rename" groupId={group.id} label="그룹 이름 저장">
            <label className="text-sm">그룹 이름<input key={group.name} name="name" defaultValue={group.name} required maxLength={40} className={inputClassName()} /></label>
          </GroupForm>
          <section className="grid gap-4"><h4 className="font-semibold">회차별 확정 장소</h4>
            {meetings.filter(m => m.group_id === group.id).sort((a,b) => a.week_number-b.week_number).map(m => {
              const [name, ...address] = (m.venue || "").split("\n");
              return <GroupForm key={m.week_number + (m.venue || "")} cohort={cohort} operation="venue" groupId={group.id} label="장소 저장" compact>
                <h5 className="font-semibold">{Math.ceil(m.week_number / 2)}회차 · {formatSeoulDateTime(m.starts_at)}</h5>
                <input type="hidden" name="week" value={m.week_number} />
                <input type="hidden" name="previousVenue" value={m.venue || ""} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">장소명<input name="placeName" defaultValue={name} maxLength={100} className={inputClassName()} /></label>
                  <label className="text-sm">주소<input name="address" defaultValue={address.join(" ")} maxLength={200} className={inputClassName()} /></label>
                </div>
              </GroupForm>;
            })}
            {!meetings.some(m => m.group_id === group.id) && <p>모임 일정을 저장하면 회차별 장소를 입력할 수 있어요.</p>}
          </section>
          <GroupEditor key={JSON.stringify([group, meetings.filter((item) => item.group_id === group.id)])} group={group} meetings={meetings} />
          {memberCount > 0 && <p className="text-sm leading-6 text-[var(--muted)]">그룹을 삭제하려면 회원 배정에서 모든 회원을 다른 그룹으로 옮겨주세요.</p>}
        </div>}
        </div>
      </div>;
    })}
  </section>;
}
