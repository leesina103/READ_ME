// 로컬 회원으로 로그인한 Chrome에서 Playwright의 browser_run_code_unsafe로 이 함수에 작업 탭을 전달합니다.
// 후기 제출 없이 각 설문의 표시 문항과 새 창 링크를 검사합니다.
export default async function testReviewForm(page) {
  const results = [];
  for (const [query, website, price] of [
    ["event=session&session=2&period=midpoint", true, false],
    ["event=session&session=2", false, false],
    ["event=cohort", true, true],
    ["event=party", false, false]
  ]) {
    await page.goto("http://localhost:3000/membership/review?" + query);
    const iframe = page.locator('iframe[title="READ ME 후기 작성 폼"]');
    await iframe.scrollIntoViewIfNeeded({ timeout: 10000 });
    const form = iframe.contentFrame();
    await form.getByText("후기 보내기", { exact: true }).waitFor({ timeout: 10000 });
    const embed = new URL(await iframe.getAttribute("src"));
    const link = new URL(await page.getByText("새 창에서 작성하기").getAttribute("href"));
    for (const key of ["event", "session", "period", "cohort"]) {
      if (embed.searchParams.get(key) !== link.searchParams.get(key)) throw new Error(query + " 새 창 링크 불일치 " + key);
    }
    if (await form.getByText(/READ ME 웹사이트/).isVisible() !== website ||
        await form.getByText(/어느 정도의 참가비가 적당하다고/).isVisible() !== price) {
      throw new Error(query + " 후기 문항 표시 오류");
    }
    results.push(query);
  }
  return results;
}
