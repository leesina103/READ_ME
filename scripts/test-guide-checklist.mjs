// 로컬 Next 서버를 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=fixture로 시작합니다.
// node scripts/test-guide-roles.mjs <pglite/dist/index.js> <playwright/index.mjs>
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

export async function testChecklist(db, uid, modulePath) {
  const { chromium } = await import(pathToFileURL(modulePath).href);
  const base = "http://127.0.0.1:3000";
  const api = createServer(async (req, res) => {
    const send = data => res.writeHead(200, {"content-type":"application/json"}).end(JSON.stringify(data));
    const path = req.url.split("?")[0].replace("/rest/v1/","");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const id = body.email === "admin@example.test" || req.headers.authorization === "Bearer fixture1" ? 1 : 3;
    const user = { id:uid(id), email:id===1?"admin@example.test":"guide@example.test", app_metadata:id===1?{role:"admin"}:{}, user_metadata:{} };
    if (path === "/auth/v1/token") return send({ user, access_token:"fixture"+id, refresh_token:"fixture", expires_in:3600, token_type:"bearer" });
    if (path === "/auth/v1/user") return send(user);
    if (path === "profiles") {
      const profile = { display_name:"테스트", onboarding_completed_at:"2026-01-01", cohort:null };
      return send(req.headers.accept.includes("vnd.pgrst.object") ? profile : [profile]);
    }
    if (path === "cohorts") return send([{name:"1기"}]);
    try {
      const result = await db.transaction(async tx => {
        await tx.query("select set_config('request.user',$1,true)",[uid(id)]);
        if (path === "guide_resource_links") return [
          ...(await tx.query("select * from public.guide_resource_links")).rows,
          {id:"soft",title:"배경음악 · Soft Felt Piano",url:"https://www.youtube.com/watch?v=-TS1Nennero"},
          {id:"linger",title:"배경음악 · LINGER",url:"https://www.youtube.com/watch?v=uTCXpYhOLGU"},
          {id:"slow",title:"배경음악 · Let Your Mind Slow",url:"https://www.youtube.com/watch?v=7U2TXjUFzxs"},
        ];
        if (path === "rpc/set_guide_check") return (await tx.query("select public.set_guide_check($1,$2,$3,$4) stamp",
          [body.p_group,body.p_week,body.p_item,body.p_checked])).rows[0].stamp;
        if (path === "rpc/edit_guide_check_item") {
          await tx.query("select public.edit_guide_check_item($1,$2,$3,$4)",[body.p_id,body.p_stage,body.p_label,body.p_remove]);
          return null;
        }
        if (/^rpc\/(guide_groups|my_guide_status|has_active_membership|guide_checklists|guide_check_items)$/.test(path))
          return (await tx.query("select public."+path.slice(4)+"() value")).rows[0].value;
        return null;
      });
      send(result);
    } catch (error) { console.error(error.message); res.writeHead(400).end(); }
  });
  const browser = await chromium.launch({channel:"chrome"});
  try {
    await new Promise((resolve,reject) => api.once("error",reject).listen(54321,"127.0.0.1",resolve));
    async function enter(role,width) {
      const page = await browser.newPage({viewport:{width,height:844}});
      page.setDefaultTimeout(15000);
      await page.goto(base+"/login?next=%2Fguide");
      await page.locator("[name=email]").fill(role+"@example.test");
      await page.locator("[name=password]").fill("fixture-test-password");
      await page.locator('button[type="submit"]').click();
      await page.locator('a[href="/guide/resources"]').click();
      await page.getByRole("heading",{name:/당일 체크리스트/}).waitFor();
      const music = page.locator("section").filter({has:page.getByRole("heading",{name:"배경음악",exact:true})});
      assert.deepEqual(await music.locator("strong").allTextContents(),
        ["LINGER","Let Your Mind Slow","Soft Felt Piano","Late-Night Piano Trio at a Manhattan Hotel Bar (3시간)"]);
      assert.equal(await music.locator("a").last().getAttribute("href"),"https://example.com/music");
      assert.equal(await page.locator('a[href="https://example.com/music"]').count(),1);
      assert(await page.locator('a[href="https://example.com/guide"]').isVisible());
      return page;
    }
    const guide = await enter("guide",390);
    const round = (page,n) => page.getByRole("button",{name:new RegExp(n+"회차")}).first();
    const water = page => page.getByRole("checkbox",{name:/^물, 간식\(사탕, 초콜릿\) 챙기기/});
    assert.equal(await round(guide,1).getAttribute("aria-expanded"),"true");
    await guide.getByText("오후 1:40 · 시작 20분 전").waitFor();
    assert.equal(await guide.getByText("도착 메시지 보내기").count(),0);
    await guide.getByText("오후 4:40 · 마무리").waitFor();
    await water(guide).check();
    await guide.getByText(/오늘 · 1\/28 완료/).waitFor();
    assert.equal(await guide.getByText("배경음악 고르기").count(),0);
    const speaker = /^블루투스 스피커 연결 및 조명·음량 조절하기/;
    const added = [/^테이블·의자 정돈 및 자리별 준비물 배치하기/, /^우드 트레이\(간식·펜 올려놓는 용도\) 2개/,
      /^장소 입실 시간 및 입장 방법 확인하기/, /^토의 2일 전까지 참여자 사전 답변/,
      speaker, /^토의 녹음 파일 운영진에게 전달하기/,
      /^아이스브레이킹 질문 정하기/, /^간식과 여분의 펜을 트레이에/,
      /^휴대폰 충전기 또는 보조배터리/, /^진행 시간표와 질문을 적은 진행자용 메모/];
    for (const name of added) await guide.getByRole("checkbox",{name}).check();
    await guide.getByText(/오늘 · 11\/28 완료/).waitFor();
    await guide.reload();
    const beforeStart = guide.getByRole("heading",{name:/시작 20분 전/}).locator("..");
    assert(await beforeStart.getByRole("checkbox",{name:speaker}).isChecked());
    assert(await water(guide).isChecked());
    for (const name of added) assert(await guide.getByRole("checkbox",{name}).isChecked());
    assert.equal(await guide.getByRole("checkbox").count(),28);
    assert.equal(await guide.getByText("체크리스트 항목 관리").count(),0);
    for (const width of [390,430,820,1280]) {
      await guide.setViewportSize({width,height:844});
      assert(await guide.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if (process.env.CHECKLIST_SCREENSHOTS) await guide.screenshot({path:process.env.CHECKLIST_SCREENSHOTS+"/checklist-"+width+".png"});
    }
    for (const number of [2,3]) {
      await round(guide,number).click();
      await guide.getByText("지난 모임 이후 시도해 본 일 나누기").waitFor();
      for (const name of added) assert(!await guide.getByRole("checkbox",{name}).isChecked());
      assert(!await water(guide).isChecked());
    }
    await round(guide,4).click();
    for (const name of added) assert(!await guide.getByRole("checkbox",{name}).isChecked());
    assert(!await water(guide).isChecked());
    await guide.getByText(/감사 인사 전하기/).waitFor();
    assert.equal(await guide.getByText(/다음 모임 날짜/).count(),0);
    const admin = await enter("admin",1280);
    await round(admin,1).click();
    assert(await water(admin).isDisabled() && await water(admin).isChecked());
    for (const name of added) assert(await admin.getByRole("checkbox",{name}).isChecked());
    await admin.locator("label small").filter({hasText:/완료/}).first().waitFor();
    await round(guide,1).click();
    await water(guide).uncheck();
    await guide.getByText("저장 중…").waitFor({state:"hidden"});
    await admin.reload();
    await round(admin,1).click();
    assert(!await water(admin).isChecked());
    const manage = admin.getByText("체크리스트 항목 관리");
    const button = name => admin.getByRole("button",{name,exact:true});
    await manage.click();
    await button("항목 추가").click();
    await admin.getByLabel("항목 이름").fill("예비 물품");
    await button("저장").click();
    await button("예비 물품 수정").waitFor();
    await guide.reload();
    await guide.getByRole("checkbox",{name:"예비 물품"}).check();
    await guide.getByText(/오늘 · 11\/29 완료/).waitFor();
    await admin.setViewportSize({width:360,height:800});
    await button("예비 물품 수정").click();
    await admin.getByLabel("항목 이름").fill("예비 물품 확인");
    await admin.getByRole("combobox",{name:"단계"}).selectOption({label:"시작 20분 전"});
    assert(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await button("저장").click();
    await button("예비 물품 확인 삭제").waitFor();
    await guide.reload();
    assert(await beforeStart.getByRole("checkbox",{name:"예비 물품 확인"}).isChecked());
    await admin.reload();
    await manage.click();
    admin.once("dialog",dialog=>dialog.accept());
    await button("예비 물품 확인 삭제").click();
    await button("예비 물품 확인 삭제").waitFor({state:"detached"});
    await guide.reload();
    await guide.getByText(/오늘 · 10\/28 완료/).waitFor();
    assert.equal(await guide.getByText("예비 물품 확인").count(),0);
    console.log("운영자 추가·수정·단계 이동·삭제 및 가이드 체크 보존 통과");
    console.log("가이드 로그인·체크·재조회·회차 분리·운영자 확인·해제 통과");
  } finally { await browser.close(); api.close(); }
}
