// node scripts/test-community-time.mjs — Chrome에서 테스트 글의 목록과 상세 시각을 확인합니다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { chromium } = createRequire(new URL("./server-monitor/package.json", import.meta.url))("playwright");
const path = "/membership/community";
const post = { id: 1, user_id: "author", title: "새벽 글", display_name: "테스트", cohort: "1기", category: "books" };
const query = {
  auth: { getUser: async () => ({ data: { user: { id: "reader" } } }) },
  rpc: async name => ({ data: name === "community_counts" ? [{ post_id: 1, comments: 0, hearts: 0, reacted: false }] : [] }),
  from: () => query, select: () => query, eq: () => query, order: () => query,
  range: () => ({ data: [post] }), maybeSingle: () => ({ data: post })
};

// 실제 페이지를 렌더링하되 회원 인증과 게시글 조회에는 테스트 데이터만 사용합니다.
function load(file) {
  const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 }
  });
  const exports = {};
  new Function("require", "exports", outputText)(name => {
    if (name === "next/navigation") return { useRouter: () => ({}) };
    if (name === "@/app/membership/community-actions") return {};
    if (name === "@/lib/supabase/server") return { createClient: async () => query };
    if (name === "@/components/CommunityPostDeleteForm" || name === "@/components/CommunityDataError") return {};
    if (name.startsWith("@/")) return load(name.slice(2) + (name.startsWith("@/data/") ? ".ts" : ".tsx"));
    return require(name);
  }, exports);
  return exports;
}

const list = load("app/membership/(member)/community/page.tsx").default;
const detail = load("app/membership/(member)/community/[postId]/page.tsx").default;
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [width, zone] of [[1280, "UTC"], [390, "Asia/Seoul"]]) {
    process.env.TZ = zone;
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    await page.route("https://community.test/**", async route => {
      const url = new URL(route.request().url());
      const view = url.pathname === path ? await list({ searchParams: {} }) : await detail({ params: { postId: url.pathname.split("/").at(-1) } });
      await route.fulfill({ contentType: "text/html; charset=utf-8", body: renderToStaticMarkup(view) });
    });
    for (const [utc, date, time] of [
      ["2026-12-31T14:59:00Z", "2026년 12월 31일", /(?:오후|PM) 11:59/],
      ["2026-12-31T15:00:00Z", "2027년 1월 1일", /(?:오전|AM) 12:00/],
      ["2026-12-31T16:30:00Z", "2027년 1월 1일", /(?:오전|AM) 01:30/]
    ]) {
      post.created_at = utc;
      await page.goto("https://community.test" + path);
      const link = page.getByRole("link", { name: /새벽 글/ });
      assert.ok((await link.innerText()).includes(date));
      await link.click();
      assert.equal(new URL(page.url()).pathname, path + "/1");
      const text = await page.locator("article").innerText();
      assert.ok(text.includes(date));
      assert.match(text, time);
    }
    console.log(zone, width, "목록 → 상세 한국 시간 확인 통과");
    await page.close();
  }
} finally {
  await browser.close();
}
