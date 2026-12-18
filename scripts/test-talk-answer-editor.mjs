// 로컬 서버와 예시 작성 권한이 있는 계정으로 실행한다.
// TALK_TEST_EMAIL, TALK_TEST_PASSWORD 설정 후 node scripts/test-talk-answer-editor.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(new URL("./server-monitor/package.json", import.meta.url))("playwright");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const base = "http://localhost:3000";
  await page.goto(base + "/login?next=%2Fmembership");
  await page.locator("[name=email]").fill(process.env.TALK_TEST_EMAIL);
  await page.locator("[name=password]").fill(process.env.TALK_TEST_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(url => url.pathname === "/membership");

  for (const width of [390, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    for (const week of [2, 4, 6, 8]) {
      await page.goto(`${base}/membership/talk/1/${week}?preview=1`);
      await page.getByRole("link", { name: /마음먹은 대로 되지 않았던 순간/ }).click();
      await page.getByRole("heading", { name: /해보고 싶었지만 망설였던 일/ }).waitFor();
      await page.getByRole("link", { name: "다음 질문" }).click();
      await page.getByRole("heading", { name: /모임 전에 작성한 사전 질문의 답변/ }).waitFor();
      await page.getByRole("textbox").fill("작성 중인 생각");
      const [previous] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("link", { name: /지난 사전 질문 답변 다시 보기/ }).click()
      ]);
      await previous.waitForURL(`${base}/membership/talk/1/${week - 1}`);
      await previous.getByRole("region", { name: "주차별 질문" }).getByRole("link").first().waitFor();
      await previous.close();
      assert.equal(await page.getByRole("textbox").inputValue(), "작성 중인 생각");
    }

    await page.goto(base + "/membership/talk/1/1?question=1&preview=1");
    await page.getByRole("button", { name: "예시 초기화" }).waitFor();
    const button = name => page.getByRole("button", { name, exact: true });
    const editor = page.getByRole("textbox");
    const bubble = page.locator('section[aria-label="질문 대화방"] article p');
    const original = "다시 읽고 싶은 문장입니다.\n".repeat(40).trim();

    await editor.fill(original);
    await button("보내기").click();
    await button("수정").waitFor();
    assert.equal(await editor.count(), 0);
    assert.equal(await bubble.innerText(), original);
    await button("수정").click();
    assert.equal(await editor.inputValue(), original);
    assert(await editor.evaluate(el => el.scrollHeight > el.clientHeight));
    await editor.fill("취소할 초안");
    await button("취소").click();
    assert.equal(await bubble.innerText(), original);
    await button("수정").click();
    assert.equal(await editor.inputValue(), original);
    await editor.fill("다시 생각해 본 답변");
    await button("저장").click();
    await bubble.filter({ hasText: "다시 생각해 본 답변" }).waitFor();
    assert.equal(await editor.count(), 0);
    await button("수정").click();
    await editor.fill("");
    await button("답변 삭제하기").click();
    const dialog = page.getByRole("dialog", { name: "예시 답변을 삭제할까요?" });
    await dialog.getByRole("button", { name: "취소" }).click();
    assert.equal(await editor.inputValue(), "");
    await button("답변 삭제하기").click();
    await dialog.getByRole("button", { name: "삭제", exact: true }).click();
    await button("보내기").waitFor();
    assert.equal(await bubble.count(), 0);
  }
} finally {
  await browser.close();
}
