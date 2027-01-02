import assert from 'node:assert/strict';

export async function checkBrowser(page, env, checks, failures = {}) {
  const site = 'https://readmebook.kr';
  page.setDefaultTimeout(15000);
  const guide = page.getByRole('dialog', { name: '푸시 알림 안내', exact: true });
  let step;
  await page.addLocatorHandler(guide, async () => {
    const previous = step;
    step = 'pushGuide';
    await guide.getByRole('button', { name: '닫기', exact: true }).click();
    await guide.waitFor({ state: 'hidden' });
    step = previous;
  });
  async function check(name, action) {
    step = 'open';
    try {
      checks[name] = await action() || 'passed';
    } catch (error) {
      // 원본 오류에는 입력값과 화면 내용이 포함될 수 있어 분류만 전송합니다.
      const reason = error.message.includes('intercepts pointer events') ? 'blocked'
        : error.name === 'TimeoutError' ? 'timeout'
        : error.code === 'ERR_ASSERTION' ? 'mismatch'
        : error.message.includes('net::ERR_') ? 'network' : 'unknown';
      failures[name] = { step, reason };
      checks[name] = 'failed';
    }
  }

  await check('가입 인증 안내', async () => {
    // 화면 분기만 확인하므로 실제 회원의 인증 토큰은 사용하지 않습니다.
    await page.goto(site + '/auth/confirm?token_hash=monitor-placeholder');
    step = 'confirm';
    const confirm = page.getByRole('button', { name: '이메일 인증 완료하기' });
    await confirm.waitFor();
    step = 'expired';
    await page.goto(site + '/auth/callback');
    await page.waitForURL(site + '/auth/confirm');
    await page.getByText(/이미 사용했거나 유효기간이 지난 링크/).waitFor();
    assert.equal(await confirm.count(), 0);
    step = 'continueLogin';
    await page.getByRole('link', { name: '로그인하고 이어가기' }).click();
    await page.waitForURL(site + '/login');
    await page.getByRole('button', { name: '로그인', exact: true }).waitFor();
  });

  // 회원은 멤버십으로 이동하므로 로그인 전에 예약 화면을 확인합니다.
  await check('예약 시간 선택', async () => {
    await page.goto(site + '/interview/apply');
    await page.getByRole('heading', { name: '인터뷰 예약', exact: true }).waitFor();
    if (await page.getByText('1기 인터뷰 예약이 마감됐어요.', { exact: true }).isVisible() ||
        await page.getByText('예약 가능한 일정을 준비하고 있어요.', { exact: true }).isVisible() ||
        await page.getByText('예약이 아직 열리지 않았어요.', { exact: true }).isVisible()) return 'no_slots';
    const dates = page.getByRole('gridcell');
    step = 'date';
    const date = dates.nth((await dates.count()) > 1 ? 1 : 0);
    await date.click();
    assert.equal(await date.getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('.interview-time-fieldset > p').innerText(), await date.getAttribute('aria-label'));
    step = 'time';
    const times = page.getByRole('radio', { name: /\d/ });
    const time = times.nth((await times.count()) > 1 ? 1 : 0);
    await time.locator('..').click();
    assert.ok(await time.isChecked());
    assert.equal(await page.locator('input[name=slotId]').inputValue(), await time.inputValue());
    step = 'birthYear';
    const submit = page.locator('.interview-apply-submit');
    assert.ok(await submit.isDisabled());
    const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(new Date()));
    await page.locator('input[name=birthYear]').fill(String(year - 30));
    // 클릭 가능 여부만 확인하고 실제 예약은 제출하지 않습니다.
    await submit.click({ trial: true });
  });

  await check('로그인', async () => {
    await page.goto(site + '/login?next=%2Fmy');
    step = 'credentials';
    await page.locator('[name=email]').fill(env.MONITOR_TEST_EMAIL);
    await page.locator('[name=password]').fill(env.MONITOR_TEST_PASSWORD);
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    step = 'library';
    await page.waitForURL(url => url.pathname === '/my');
    await page.getByRole('heading', { name: /님의 서재/ }).waitFor();
  });

  if (checks['로그인'] !== 'passed') return;
  await check('토크방', async () => {
    await page.goto(site + '/membership/talk');
    step = 'schedule';
    const cohort = page.locator('section[id^=cohort-]').first();
    await cohort.waitFor();
    assert.equal(await page.getByText(/작성 일정을 불러오지 못했어요/).count(), 0);
    const week = cohort.locator('a[href*="/membership/talk/"]:not([href$="/0"])').first();
    if (!await week.count()) {
      assert.equal(await cohort.getByText(/일정 준비 중|열림$/).count(), 8);
      step = 'intro';
      await cohort.locator('a[href$="/0"]').click();
      await page.locator('#peer-introduction-title').waitFor();
      assert.equal(await page.locator('main [role=alert]').count(), 0);
      return 'weeks_locked';
    }
    step = 'week';
    await week.click();
    step = 'question';
    await page.locator('section[aria-label="주차별 질문"] a[href*="question="]').first().click();
    step = 'room';
    await page.locator('section[aria-label="질문 대화방"] h2').first().waitFor();
  });

  await check('로그아웃·재접근 제한', async () => {
    await page.goto(site + '/my');
    step = 'logout';
    await page.getByRole('button', { name: '로그아웃', exact: true }).click();
    await page.waitForURL(url => url.pathname !== '/my');
    step = 'restricted';
    await page.goto(site + '/my');
    await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('next') === '/my');
    await page.getByRole('button', { name: '로그인', exact: true }).waitFor();
  });
}
