import Image from "next/image";
import { TalkPhoto } from "@/components/TalkPhoto";

export function TalkRoomPreview({ variant = "question" }: { variant?: "question" | "output" }) {
  const isOutput = variant === "output";

  return (
    <figure className="season-cycle__figure season-cycle__figure--talk">
      <div className="season-cycle__frame">
        <TalkPhoto>
          <Image
            src={`/after-talk-${variant}.webp`}
            width={780}
            height={isOutput ? 1064 : 840}
            unoptimized
            alt={isOutput ? "모임에서 나눈 이야기를 일상에서 실천해 본 세 사람의 기록" : "책에서 기억에 남은 대목을 묻는 리미의 질문과 세 사람의 답변"}
          />
        </TalkPhoto>
      </div>
      <figcaption>READ ME 대화방 · 예시 답변</figcaption>
    </figure>
  );
}
