export function MeetingVenue({ venue, pending = "모임 장소는 모임 2일 전부터 나의 서재에서 확인하실 수 있어요." }: { venue?: string | null; pending?: string }) {
  if (!venue?.trim()) return <span className="block">{pending}</span>;
  const [name, ...lines] = venue.trim().split("\n");
  const address = lines.join(" ").trim();
  return <span className="block">장소: {name}
    {address && <span className="block">주소: {address}</span>}
    <a href={`https://map.naver.com/p/search/${encodeURIComponent(address || name)}`} target="_blank" rel="noopener noreferrer" className="block text-[var(--forest)] underline underline-offset-4">
      네이버 지도에서 보기
    </a>
  </span>;
}
