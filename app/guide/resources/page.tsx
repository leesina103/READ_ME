import { guideSession } from "@/lib/guide/access";
import { GuideShell } from "@/components/GuideShell";
import { ArrowUpRight } from "lucide-react";
import { GuideResourceForm, RemoveGuideResource } from "./GuideResourceForm";
import { GuideChecklists } from "./GuideChecklists";
import { seoulDateKey } from "@/lib/admin/format";

export const metadata = { title: "가이드 자료", robots: { index: false, follow: false } };

const musicPrefix = /^배경음악 · /;
const featuredMusic = [
  "https://www.youtube.com/watch?v=uTCXpYhOLGU",
  "https://www.youtube.com/watch?v=7U2TXjUFzxs",
  "https://www.youtube.com/watch?v=-TS1Nennero",
];

function musicOrder(url: string) {
  const index = featuredMusic.indexOf(url);
  return index < 0 ? featuredMusic.length : index;
}

export default async function ResourcesPage() {
  const { supabase, isAdmin } = await guideSession();
  const [resources, cohorts, lists, items] = await Promise.all([
    supabase.from("guide_resource_links").select("id,title,url,cohort,round")
      .order("cohort", { nullsFirst: true }).order("round").order("created_at").order("id"),
    isAdmin ? supabase.from("cohorts").select("name").order("starts_at", { ascending: false }) : null,
    supabase.rpc("guide_checklists"),
    supabase.rpc("guide_check_items")
  ]);

  const links = resources.data ?? [];
  const music = links.filter(link => musicPrefix.test(link.title))
    .sort((a, b) => musicOrder(a.url) - musicOrder(b.url));
  const documents = links.filter(link => !musicPrefix.test(link.title));

  function resourceSection(title: string, items: typeof links) {
    return (
      <section className="guide-card">
        <h2>{title}</h2>
        {resources.error ? (
          <p role="alert">자료를 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요.</p>
        ) : items.length ? (
          <div className="divide-y divide-[var(--line)]">
            {items.map(resource => (
              <div key={resource.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <a href={resource.url} target="_blank" rel="noreferrer"
                className="flex min-h-11 items-center justify-between gap-3 py-2 text-[var(--forest)] hover:underline">
                <span className="min-w-0">
                  <span className="block text-sm text-[var(--muted)]">{resource.cohort ? `${resource.cohort} · ${resource.round}회차` : "공통 자료"}</span>
                  <strong className="font-semibold">{resource.title.replace(musicPrefix, "")}</strong>
                </span>
                <ArrowUpRight size={18} aria-hidden="true" className="shrink-0" />
              </a>
              {isAdmin && <RemoveGuideResource id={resource.id} title={resource.title} />}
              </div>
            ))}
          </div>
        ) : <p>아직 등록된 자료가 없습니다.</p>}
      </section>
    );
  }

  return (
    <GuideShell title="가이드 자료">
      <section className="guide-card">
        <h2>{isAdmin ? "당일 체크리스트 현황" : "당일 체크리스트"}</h2>
        {lists.error || items.error || !Array.isArray(items.data) || !Array.isArray(lists.data)
          ? <p role="alert">체크리스트를 불러오지 못했습니다. 새로고침해 주세요.</p>
          : <GuideChecklists groups={lists.data} items={items.data} admin={isAdmin} today={seoulDateKey(new Date().toISOString())} />}
      </section>
      {resourceSection("발제문·운영 자료", documents)}
      {music.length > 0 && resourceSection("배경음악", music)}
      {isAdmin && (
        <section className="guide-card">
          <h2>자료 링크 등록</h2>
          {resources.error || !cohorts || cohorts.error
            ? <p role="alert">자료 또는 기수 정보를 불러오지 못해 등록할 수 없습니다.</p>
            : <GuideResourceForm cohorts={cohorts.data.map(cohort => cohort.name)} />}
        </section>
      )}
      <section className="guide-card">
        <h2>모임 준비와 진행</h2>
        <ol>
          <li>담당 모임 명단과 회차별 일정·장소를 확인합니다.</li>
          <li>공개된 주차의 참여자 답변을 읽고 대화의 출발점을 준비합니다.</li>
          <li>일정·장소를 바꿀 때는 변경 전후를 확인하고 저장합니다. 변경 사항은 참여자에게 직접 안내합니다.</li>
          <li>토의 전 내가 생각한 답 → 오늘 새로 들은 관점 → 다음 주에 살펴볼 행동이나 질문 순서로 기록을 돕습니다.</li>
          <li>승인·입금·정원 변경과 담당 모임 변경은 운영자에게 요청합니다.</li>
        </ol>
      </section>
    </GuideShell>
  );
}
