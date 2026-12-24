"use client";

import { useRef, type ReactNode } from "react";
import { X, ZoomIn } from "lucide-react";

export function TalkPhoto({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);

  return <>
    <button type="button" className="talk-photo" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      {children}
      <ZoomIn size={28} aria-hidden="true" />
      <span className="sr-only">크게 보기</span>
    </button>
    <dialog ref={dialog} className="talk-photo-dialog" aria-label="대화방 크게 보기"
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <button type="button" onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" />닫기</button>
      {children}
    </dialog>
  </>;
}
