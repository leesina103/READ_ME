"use client";

import "./globals.css";
import { PageNotice } from "@/components/PageNotice";

export default function GlobalError() {
  return (
    <html lang="ko">
      <body><PageNotice retry={() => window.location.reload()} /></body>
    </html>
  );
}
