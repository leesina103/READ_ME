// npm ci --prefix scripts/server-monitor 후 node --env-file=.env.local --env-file=.env.monitor.local scripts/server-monitor/member-order.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const env = process.env;
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const credentials = { email: env.MONITOR_TEST_EMAIL, password: env.MONITOR_TEST_PASSWORD };
const { data: auth, error } = await db.auth.signInWithPassword(credentials);
assert.ifError(error);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ baseURL: 'http://localhost:3000', viewport: { width: Number(env.TEST_VIEWPORT_WIDTH || 1280), height: 850 } });
  await page.goto('/login?next=%2Fmembership%2Fmembers');
  await page.locator('[name=email]').fill(credentials.email);
  await page.locator('[name=password]').fill(credentials.password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await page.waitForURL('**/membership/members');
  async function rows(query) {
    const { data, error } = await query;
    assert.ifError(error);
    return data;
  }
  const cards = page.locator('main article h3');
  const directory = await cards.evaluateAll(headings => headings.map(h => ({ id: h.id.slice(7,-6), name: h.firstChild.textContent })));
  assert.ok(directory.length);
  const cohortLabel = await page.locator('main section[aria-label$="멤버 소개"] h2').innerText();
  await page.goto('/membership/talk/' + parseInt(cohortLabel) + '/0');
  const peers = await page.locator('.first-meeting-room__peers article h3').allTextContents();
  assert.deepEqual(peers, directory.filter(member => member.id !== auth.user.id).map(member => member.name));
  console.log('멤버 소개와 첫 만남의 동료 소개 순서 일치', peers.length);

  for (const tab of ['books', 'writing']) {
    await page.goto('/membership/community?tab=' + tab);
    const posts = await rows(db.from('community_posts').select('id').eq('category', tab).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(20));
    assert.deepEqual(await page.locator('main ol li a').evaluateAll(links => links.map(a => a.pathname)), posts.map(p => '/membership/community/' + p.id));
    console.log('커뮤니티 최신순', tab, posts.length);
  }
  await page.goto('/membership/talk');
  const week = page.locator('section[id^=cohort-] a[href*="/talk/"]:not([href$="/0"])').first();
  await week.click();
  await page.locator('section[aria-label="주차별 질문"]').waitFor();
  const url = new URL(page.url());
  const weekNumber = Number(url.pathname.split('/').at(-1));
  const cohort = url.pathname.split('/').at(-2) + '기';
  await page.locator('section[aria-label="주차별 질문"] a').first().click();
  await page.locator('section[aria-label="질문 대화방"] h2').waitFor();
  const question = Number(new URL(page.url()).searchParams.get('question'));
  const answers = await rows(db.from('talk_question_answers').select('user_id,content,created_at').eq('cohort',cohort).eq('week_number',weekNumber).eq('question_number',question).order('created_at',{ascending:false}).order('id',{ascending:false}));
  const bubbles = page.locator('section[aria-label="질문 대화방"] article p');
  assert.ok(JSON.stringify(await bubbles.allTextContents()) === JSON.stringify(answers.map(a => a.content)), '화면의 답변 순서 불일치');
  console.log('질문 대화방 답변 순서 일치', answers.length);
  const dates = page.locator('section[aria-label="질문 대화방"] time');
  const seoul = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric', hour:'numeric', minute:'2-digit', hour12:true});
  assert.deepEqual(await dates.allTextContents(), answers.map(a => seoul.format(new Date(a.created_at)).replace('AM','오전').replace('PM','오후')));
  console.log('질문 대화방 작성 일시 일치', answers.length);

  const activities = await rows(db.from('activities').select('id,kind,starts_at,status').neq('status','draft').order('starts_at'));
  const mine = await rows(db.from('activity_registrations').select('activity_id,status').eq('user_id',auth.user.id));
  const now = Date.now();
  const upcoming = activities.filter(a => Date.parse(a.starts_at)>now && a.status!=='cancelled');
  for (const tab of ['book-club','gatherings']) {
    await page.goto('/membership/activities?tab='+tab);
    assert.equal(await page.locator('main [role=alert]').count(),0);
    const ids = await page.locator('section[aria-label="모임 목록"] > .activity-grid a').evaluateAll(links=>links.map(a=>a.pathname.split('/').at(-1)));
    assert.deepEqual(ids,upcoming.filter(a=>a.kind===tab).map(a=>a.id));
    const reserved = upcoming.filter(a=>mine.some(r=>r.activity_id===a.id && r.status!=='cancelled'));
    const shown = await page.locator('section[aria-labelledby="my-activities"] a').evaluateAll(links=>links.map(a=>a.pathname.split('/').at(-1)));
    assert.deepEqual(shown.slice(0,reserved.length),reserved.map(a=>a.id));
    console.log('모임 시작 시각순',tab,ids.length,'예정된 내 신청',reserved.length);
  }
  await page.goto('/membership/guides');
  const labels = await page.locator('main section[id^=guide-] h2 + p').allTextContents();
  assert.ok(labels.length);
  const days = '월화수목금토일';
  const first = labels.map(label=>{
    if(label==='담당 일정 미정') return 8;
    assert.match(label,/^[월화수목금토일](·[월화수목금토일])*요일 담당$/);
    const order=label.split('요일 담당')[0].split('·').map(day=>days.indexOf(day));
    assert.deepEqual(order,[...new Set(order)].sort((a,b)=>a-b));
    return order[0];
  });
  assert.deepEqual(first,[...first].sort((a,b)=>a-b));
  console.log('가이드 담당 요일 순서',labels.join(', '));
} finally {
  await browser.close();
  await db.auth.signOut({scope:'local'});
}
