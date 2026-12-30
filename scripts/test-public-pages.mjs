// 로컬 개발 서버와 Chrome 준비 후 node scripts/test-public-pages.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("./server-monitor/package.json", import.meta.url))("playwright");
const baseURL = "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ baseURL });
  page.setDefaultTimeout(8000);
  const get = path => page.request.get(path, { maxRedirects: 0 });
  const robots = await get("/robots.txt");
  assert.equal(robots.status(),200);
  assert.ok((await robots.text()).includes("Sitemap: " + baseURL + "/sitemap.xml"));
  const sitemap = await get("/sitemap.xml");
  assert.equal(sitemap.status(),200);
  const paths = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => {
    const url = new URL(match[1]);
    assert.equal(url.origin,baseURL);
    return url.pathname;
  });
  assert.deepEqual(paths.sort(), ["/", "/about", "/themes", "/themes/relationship", "/themes/self", "/themes/change",
    "/themes/emotion", "/themes/life", "/themes/work", "/meeting", "/interview", "/story"].sort());
  for (const path of paths) {
    const response = await get(path);
    assert.equal(response.status(),200,path);
    assert.ok(!response.headers()["x-robots-tag"]?.includes("noindex"),path);
    const scripts = [...(await response.text()).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1, path);
    const data = JSON.parse(scripts[0][1]);
    assert.equal(data["@context"], "https://schema.org");
    if (path === "/") {
      const [org, site] = data["@graph"];
      assert.equal(org["@type"], "Organization");
      assert.equal(site["@type"], "WebSite");
      assert.equal(site.publisher["@id"], org["@id"]);
      assert.equal(org["@id"], baseURL + "/#organization");
      assert.ok(org.sameAs.includes("https://www.instagram.com/readmebook_kr/"));
      for (const node of [org, site]) {
        assert.equal(node.name, "READ ME");
        assert.equal(node.alternateName, "리드미");
        assert.equal(node.url, baseURL + "/");
      }
    } else {
      assert.equal(data["@type"], "BreadcrumbList", path);
      const expected = path.startsWith("/themes/") ? ["/", "/themes", path] : ["/", path];
      assert.deepEqual(data.itemListElement.map(item => item.item), expected.map(p => baseURL + p));
      data.itemListElement.forEach((item, index) => {
        assert.equal(item.position, index + 1);
        assert.ok(item.name.trim());
      });
    }
  }
  for (const path of ["/login","/signup","/interview/apply","/membership/apply/1","/invitation/1","/preview/error"]) {
    const response = await get(path);
    assert.match(response.headers()["x-robots-tag"] ?? "",/noindex/,path);
    assert.ok(!(await response.text()).includes("application/ld+json"), path);
  }
  const invitation = await page.request.get("/invitation/1", { headers: { "User-Agent": "facebookexternalhit/1.1" } });
  assert.equal(invitation.status(),200);
  const html = await invitation.text();
  assert.ok(html.includes('property="og:image" content="' + baseURL + '/invitation-share.jpg"'));
  assert.ok(html.includes('property="og:image:width" content="1200"'));
  assert.ok(html.includes('property="og:image:height" content="630"'));
  const image = await get("/invitation-share.jpg");
  assert.equal(image.status(),200);
  assert.equal(image.headers()["content-type"],"image/jpeg");
  console.log("사이트맵 12개 주소, 검색 제외, 초대장 이미지 응답 통과");
  for (const [path, count] of [["/", 4], ["/meeting", 5], ["/interview", 5]]) {
    await page.goto(path, { waitUntil: "domcontentloaded", timeout: 30000 });
    const items = page.locator("main .faq-list details");
    assert.equal(await items.count(), count, path);
    if (path === "/") {
      for (const question of ["독서모임이 처음인데 괜찮나요?", "혼자 참여해도 괜찮나요?"]) {
        assert.equal(await items.locator("summary").filter({ hasText: question }).count(), 1);
      }
    }
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      for (const item of await items.all()) {
        const summary = item.locator("summary");
        await summary.click();
        assert.ok(await item.locator("p").isVisible(), path);
        assert.ok(await item.locator("p").evaluate(el => el.scrollWidth <= el.clientWidth), path);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path);
        await summary.click();
        assert.ok(await item.locator("p").isHidden(), path);
      }
    }
    console.log(path, count, "개 FAQ 열기·닫기와 가로 넘침 검사 통과");
  }
  for (const width of [1280,820,430,360,320]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/about");
    for (const path of ["/missing-readme-example","/preview/error"]) {
      const missing = path.startsWith("/missing");
      const response = await page.goto(path, {waitUntil:"networkidle"});
      assert.equal(response.status(),missing ? 404 : 200);
      await page.getByRole("heading",{name:missing ? "페이지를 찾을 수 없어요." : "페이지를 불러오지 못했어요."}).waitFor();
      await page.locator("main img").evaluate(img => img.decode());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if (missing && width === 320) await page.getByRole("link",{name:"홈으로 돌아가기",exact:true}).click();
      else await page.getByRole("button",{name:missing?"이전 페이지로":"다시 시도하기"}).click();
      await page.waitForURL(missing && width !== 320 ? "/about" : "/");
    }
    console.log(width,"오류 안내·화면 이동·가로 넘침 검사 통과");
  }
} finally {
  await browser.close();
}
