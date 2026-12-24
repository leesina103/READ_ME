import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once, EventEmitter } from "node:events";
import https from "node:https";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import webpush from "web-push";

const { chromium } = createRequire(new URL("./server-monitor/package.json", import.meta.url))("playwright");
const base = "http://127.0.0.1:3000";

// 로컬 Supabase 대역은 테스트 회원 두 명과 메모리 DB만 사용한다.
export async function runBrowser(db, uid, asUser, feed) {
  const testMode = process.argv.includes("--test-mode");
  const pushes = [];
  const outgoing = [];
  const originalRequest = https.request;
  const feedbackMode = process.argv.includes("--feedback");
  if (testMode || feedbackMode) https.request = function(options, callback) {
    if (options.hostname !== "fcm.googleapis.com") return originalRequest.apply(this,arguments);
    const req = new EventEmitter();
    req.write = body => outgoing.push({path:options.path,bytes:body.length,time:Date.now()});
    req.end = () => {
      const res = Object.assign(new EventEmitter(),{statusCode:201,headers:{}});
      callback(res);
      res.emit("end");
    };
    return req;
  };
  const group = {id:uid(4),name:"토요일",cohort:"1기",duration_minutes:130,venue:"서울",host_name:"테스트",host_style:"소개",members:[],pending:0,audit:[]};
  await db.query("insert into talk_meetings(group_id,week_number,starts_at) values ($1,5,'2035-01-30 14:00+09'),($1,7,'2035-02-13 14:00+09')",[group.id]);
  const meetings = async () => (await db.query("select * from talk_meetings where group_id=$1 order by week_number",[group.id])).rows;
  let activity;
  let noticeId;
  const api = createServer(async (req,res) => {
    const url = new URL(req.url,base);
    const name = url.pathname.split("/").at(-1);
    const n = req.headers.authorization === "Bearer reader" ? 2 : 1;
    const user = {id:uid(n),app_metadata:{role:n===1?"admin":"member"},user_metadata:{}};
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const args = JSON.parse(raw || "{}");
    const id = url.searchParams.get("id")?.slice(3);
    const send = value => { res.setHeader("Content-Type","application/json"); res.end(JSON.stringify(value)); };
    try {
      switch (name) {
        case "token": {
          const token = args.email==="reader@example.test" ? "reader" : "admin";
          const id = uid(token==="reader" ? 2 : 1);
          await db.query("update auth.users set last_sign_in_at=now() where id=$1",[id]);
          return send({access_token:token,refresh_token:"fixture",expires_in:3600,token_type:"bearer",user:{id}});
        }
        case "push_guide_account": return send((await asUser(n,"select push_guide_account() as account"))[0].account);
        case "user": return send(user);
        case "profiles": {
          const row = {display_name:"독서친구",cohort:"1기",onboarding_completed_at:new Date()};
          return send(req.headers.accept?.includes("vnd.pgrst.object") ? row : [row]);
        }
        case "admin_list_cohorts": return send([{name:"1기",starts_at:"2026-12-01T00:00:00+09:00",ends_at:null}]);
        case "talk_groups": return send([group]);
        case "talk_meetings": return send(await meetings());
        case "my_guide_status": return send("active");
        case "guide_group_detail": return send({...group,meetings:await meetings()});
        case "guide_save_group":
          for (const row of args.p_details.meetings) await db.query("update talk_meetings set starts_at=$1 where group_id=$2 and week_number=$3",[row.starts_at,args.p_group,row.week_number]);
          return send(null);
        case "admin_set_meeting_venue":
          await db.query("update talk_meetings set venue=$1 where group_id=$2 and week_number=$3",[args.p_name+"\n"+args.p_address,args.p_group,args.p_week]);
          return send(null);
        case "has_active_membership": return send(true);
        case "membership_staff_context": return send({role:user.app_metadata.role,cohorts:[]});
        case "member_notifications": return send(await feed(n,args.p_read));
        case "member_notices":
          if(req.method==="POST") {
            const [row] = await asUser(n,"insert into member_notices(title,body) values($1,$2) returning id",[args.title,args.body]);
            noticeId=row.id;
            return send(row);
          }
          if(req.method==="DELETE") return send(await asUser(n,"delete from member_notices where id=$1",[id]));
          return send(await asUser(n,"select * from member_notices"));
        case "community_counts": return send(await asUser(n,"select * from community_counts($1)",[args.p_ids]));
        case "community_comments": return send(await asUser(n,"select * from community_comments($1,$2)",[args.p_post,args.p_page]));
        case "save_community_feedback":
          return send((await asUser(n,"select save_community_feedback($1,$2,$3,$4) as id",[args.p_post,args.p_action,args.p_comment,args.p_content]))[0].id);
        case "update_community_post":
          await asUser(n,"select update_community_post($1,$2,$3,$4,$5,$6,$7)",[args.p_post_id,args.p_category,args.p_title,args.p_content,args.p_book_title,args.p_book_author,args.p_external_url]);
          return send(null);
        case "community_posts": return send(await asUser(n,id?"select * from community_posts where id=$1":"select * from community_posts",id?[id]:[]));
        case "create_community_post": return send(Number((await asUser(n,"select create_community_post($1,$2,$3,$4,$5,$6) as id",
          [args.p_category,args.p_title,args.p_content,args.p_book_title,args.p_book_author,args.p_external_url]))[0].id));
        case "claim_member_push":
          pushes.push(args.p_kind);
          if (feedbackMode) return send((await db.query("select * from claim_member_push($1,$2)",[args.p_kind,args.p_id])).rows);
          return send([]);
        case "admin_guide_overview": return send({people:[{id:uid(1),nickname:"테스트 가이드",status:"active"}]});
        case "save_activity":
          activity={...args.p_data,id:uid(8),reserved_count:0};
          return send(activity.id);
        case "activities": return send([activity]);
        case "member_push_devices":
          if(req.method==="POST") return send((await db.query("insert into member_push_devices(endpoint,user_id,auth,p256dh) values($1,$2,$3,$4)",[args.endpoint,args.user_id,args.auth,args.p256dh])).rows);
          if(req.method==="DELETE") return send((await db.query("delete from member_push_devices")).rows);
          if(req.method==="PATCH") return send((await db.query("update member_push_devices set muted=$1 returning muted",[args.muted])).rows[0]);
          return send((await db.query("select muted from member_push_devices")).rows);
        default: return send([]);
      }
    } catch(e) { console.error(name,e.message); res.statusCode=500; send({message:e.message}); }
  });
  api.listen(0,"127.0.0.1");
  await once(api,"listening");
  const keys = webpush.generateVAPIDKeys();
  Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:"+api.address().port,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture",MEMBER_NOTIFICATIONS_MODE:testMode?"test":"live",SUPABASE_SECRET_KEY:"fixture",MEMBER_PUSH_CRON_SECRET:"test-only",VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey});
  const {default:next} = await import("next");
  const app = next({dev:true,hostname:"127.0.0.1",port:3000});
  const server = createServer(app.getRequestHandler());
  let browser;
  try {
    await app.prepare();
    server.listen(3000,"127.0.0.1");
    await once(server,"listening");
    browser = await chromium.launch({channel:"chrome"});
    async function member(token,width) {
      const context = await browser.newContext({viewport:{width,height:840}});
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on("pageerror",e=>console.error(e.message));
      const session = {access_token:token,refresh_token:"fixture",expires_at:Math.floor(Date.now()/1000)+3600,user:{id:uid(token==="reader"?2:1)}};
      await page.context().addCookies([{url:base,name:"sb-127-auth-token",value:"base64-"+Buffer.from(JSON.stringify(session)).toString("base64url")}]);
      return page;
    }
    if (feedbackMode) {
      const device = webpush.generateVAPIDKeys();
      await db.query("insert into member_push_devices(endpoint,user_id,auth,p256dh) values($1,$2,$3,$4)",
        ["https://fcm.googleapis.com/fcm/send/author",uid(1),randomBytes(16).toString("base64url"),device.publicKey]);
      const { checkBrowser } = await import("./test-community-feedback.mjs");
      await checkBrowser(base, member);
      assert.deepEqual(pushes,["post","comment","post","comment"]);
      assert.equal(outgoing.length,2);
      assert.ok(outgoing.every(i=>i.path==="/fcm/send/author" && i.bytes>0));
      console.log("두 게시판 모두 댓글 등록 때에만 작성자 기기로 전송 요청 확인");
      return;
    }
    if (testMode) {
      assert.equal((await fetch(base+"/api/member-push",{method:"POST",headers:{authorization:"Bearer test-only"}})).status,404);
      const reader = await member("reader",390);
      await reader.goto(base+"/membership/community");
      await reader.getByText("글쓰기",{exact:true}).waitFor();
      assert.equal(await reader.locator(".bell-toggle").count(),0);
      await reader.goto(base+"/admin/notifications");
      assert.notEqual(new URL(reader.url()).pathname,"/admin/notifications");
      await reader.goto(base+"/admin/notifications/writing");
      const blocked = new URL(reader.url());
      assert.ok(blocked.pathname==="/my" || (blocked.pathname==="/login" && blocked.searchParams.get("next")==="/my"));
      const admin = await member("admin",390);
      const device = webpush.generateVAPIDKeys();
      await admin.addInitScript(keys => {
        Notification.requestPermission = async () => "granted";
        PushManager.prototype.getSubscription = async () => ({toJSON:()=>({endpoint:"https://fcm.googleapis.com/fcm/send/only-this-phone",keys})});
      },{auth:randomBytes(16).toString("base64url"),p256dh:device.publicKey});
      assert.equal((await admin.goto(base+"/admin/notices")).status(),404);
      await admin.goto(base+"/admin");
      assert.equal(await admin.locator('a[href="/admin/notices"]').count(),0);
      await admin.locator('a[href="/admin/notifications"]').click();
      const select = admin.getByLabel("알림 종류");
      await select.waitFor();
      const values = await select.locator("option").evaluateAll(nodes=>nodes.map(n=>n.value));
      assert.equal(values.length,10);
      for (const kind of values) {
        await select.selectOption(kind);
        await admin.getByText("이 기기에 테스트 알림 보내기").click();
        await admin.getByRole("status").filter({hasText:"접수했어요"}).waitFor();
      }
      assert.equal(outgoing.length,values.length);
      assert.ok(outgoing.every(item=>item.path==="/fcm/send/only-this-phone" && item.bytes>0));
      const testBell = admin.locator(".bell-toggle");
      const rows = admin.locator("dialog .bell-row");
      const labels = await select.locator("option").allTextContents();
      await testBell.click();
      assert.equal(await rows.count(),values.length);
      for (const [index,kind] of values.entries()) {
        const row = admin.locator('[id="test:'+kind+'"] .bell-row');
        await row.click();
        await admin.waitForURL(base+"/admin/notifications/"+kind);
        await admin.getByText("알림 상세 화면으로 이동했어요.").waitFor();
        assert.equal(await admin.locator("main h1").innerText(),labels[index]);
        assert.equal(await admin.locator("dialog.bell-panel[open]").count(),0);
        await testBell.click();
        assert.equal(await row.getAttribute("data-unread"),"false");
        assert.equal(await admin.locator('dialog .bell-row[data-unread="true"]').count(),values.length-index-1);
      }
      await admin.getByRole("button",{name:"알림 닫기"}).click();
      await admin.getByText("알림 테스트로 돌아가기").click();
      await admin.waitForURL(/notifications[?]sample=record/);
      assert.equal(await select.inputValue(),"record");
      for(const width of [320,390,1280]) {
        await admin.setViewportSize({width,height:840});
        assert.ok(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if(width===390) await admin.screenshot({path:"outputs/admin-push-test.png"});
      }
      const detail = await admin.context().newPage();
      assert.equal((await detail.goto(base+"/admin/notifications/unknown")).status(),404);
      await detail.goto(base+"/admin/notifications?sample=books&from=push");
      await detail.getByRole("heading",{name:"인생책 소개",exact:true}).waitFor();
      const start = Date.now();
      await admin.getByText("30초 뒤 이 기기로 받기").click();
      await admin.getByRole("status").filter({hasText:"예약했어요"}).waitFor();
      assert.equal(outgoing.length,values.length);
      const worker = admin.context().serviceWorkers().find(w=>w.url().endsWith("/member-push.js"));
      for (const kind of values) {
        const destination = await worker.evaluate(async kind => {
          let notification, pending, opened;
          self.clients.openWindow = async url => { opened=url; };
          self.registration.showNotification = async (_,options) => { notification=options; };
          const href="/admin/notifications?sample="+kind+"&from=push";
          const push=new PushEvent("push",{data:JSON.stringify({body:kind,href,tag:kind})});
          push.waitUntil=p=>{pending=p;};
          self.dispatchEvent(push);
          await pending;
          const click=new Event("notificationclick");
          Object.assign(click,{notification:{...notification,close(){}},waitUntil(p){pending=p;}});
          self.dispatchEvent(click);
          await pending;
          return opened;
        },kind);
        assert.equal(destination,base+"/admin/notifications/"+kind);
        await detail.goto(destination);
        const name=await select.locator('option[value="'+kind+'"]').innerText();
        await detail.getByRole("heading",{name,exact:true}).waitFor();
        await detail.getByText("알림 상세 화면으로 이동했어요.").waitFor();
        assert.ok(await detail.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await detail.getByText("알림 테스트로 돌아가기").click();
      await detail.waitForURL(/notifications[?]sample=record/);
      await detail.close();
      assert.equal(await select.inputValue(),"record");
      await admin.close();
      while(outgoing.length===values.length && Date.now()-start<40000) await new Promise(resolve=>setTimeout(resolve,250));
      assert.equal(outgoing.length,values.length+1);
      assert.ok(outgoing.at(-1).time-start>=30000 && outgoing.at(-1).path==="/fcm/send/only-this-phone");
      assert.deepEqual(pushes,[]);
      assert.equal((await db.query("select * from member_push_devices")).rows.length,0);
      console.log("테스트 모드 · 회원 차단, 관리자 10종 상세 화면, 탭 종료 뒤 30초 단일 기기 전송 대역 통과");
      return;
    }
    assert.equal((await fetch(base+"/api/member-push",{method:"POST"})).status,401);
    assert.equal((await fetch(base+"/api/member-push",{method:"POST",headers:{authorization:"Bearer test-only"}})).status,204);
    async function login(token,width,page) {
      page ??= await browser.newPage({viewport:{width,height:840}});
      await page.context().clearCookies();
      page.setDefaultTimeout(15000);
      await page.goto(base+"/login?next=/membership/community");
      await page.locator('[name="email"]').fill(token+"@example.test");
      await page.locator('[name="password"]').fill("fixture-only");
      await page.locator('form button[type="submit"]').click();
      await page.waitForURL(base+"/membership/community");
      return page;
    }
    for (const [token,width] of [["reader",390],["reader",1280],["admin",1280]]) {
      const page = await login(token,width);
      const guide = page.getByRole("dialog",{name:"푸시 알림 안내"});
      await guide.waitFor();
      assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth));
      if(token==="reader") {
        await guide.getByText("알림 설정하기").click();
        await page.getByRole("dialog",{name:"푸시 알림 설정"}).getByText("푸시 켜기").waitFor();
        await page.evaluate(()=>{Notification.requestPermission=async()=>"denied";});
        await page.getByText("푸시 켜기",{exact:true}).click();
        await page.getByText(/시크릿 창이라면/).waitFor();
        await page.getByLabel("알림 닫기").click();
      } else await guide.getByText("닫기",{exact:true}).click();
      await guide.waitFor({state:"hidden"});
      const again = await login(token,width,page);
      await again.waitForLoadState("networkidle");
      assert.equal(await again.locator("dialog[open]").count(),0);
      await again.close();
    }
    await db.exec("update auth.users set last_sign_in_at=null");
    console.log("기기별 첫 로그인 안내, 설정 진입, 닫기 및 같은 브라우저 재로그인 시 미표시 통과");
    const admin = await member("admin",1280);
    await admin.goto(base+"/admin");
    await admin.locator('a[href="/admin/notices"]').click();
    await admin.getByLabel("제목").fill("모임 장소 안내");
    await admin.getByLabel("내용").fill("이번 모임은 2층이에요.");
    await admin.getByText("전체 회원에게 공지 올리기").click();
    await admin.getByText("공지를 올렸습니다.").waitFor();
    await admin.reload();
    await admin.locator("article").getByText("모임 장소 안내").waitFor();
    await admin.goto(base+"/admin/activities/new");
    for (const [field,value] of Object.entries({kind:"gatherings",host_id:uid(1),status:"open"})) {
      await admin.locator('form [name="'+field+'"]').selectOption(value);
    }
    for (const [field,value] of Object.entries({title:"독서 산책",description:"같이 걸어요",location:"서울",bank_info:"테스트 계좌",starts_at:"2035-03-12T14:00",closes_at:"2035-03-11T14:00"})) {
      await admin.locator('form [name="'+field+'"]').fill(value);
    }
    await admin.getByText("모임 저장",{exact:true}).click();
    await admin.getByText("모임을 저장했습니다.").waitFor();
    for (const category of ["books","writing"]) {
      await admin.goto(base+"/membership/community?tab="+category);
      await admin.getByText("글쓰기",{exact:true}).click();
      if(category==="books") {
        await admin.locator('[name="bookTitle"]').fill("데미안");
        await admin.locator('[name="bookAuthor"]').fill("헤르만 헤세");
      }
      await admin.locator('[name="title"]').fill("테스트 "+category);
      await admin.locator('[name="content"]').fill("다시 읽은 소감입니다.");
      await admin.getByText("글 등록하기").click();
      await admin.locator("article h1").getByText("테스트 "+category).waitFor();
    }
    await admin.goto(base+"/guide/groups/"+group.id);
    const date = admin.locator('input[type="datetime-local"]').first();
    await date.fill("2035-01-02T15:30");
    await admin.getByText("변경 내용 확인",{exact:true}).click();
    await admin.getByText("확인하고 저장",{exact:true}).click();
    await admin.waitForFunction(()=>document.querySelector('input[name="before"]')?.value.includes("06:30"));
    await admin.reload();
    assert.equal(await date.inputValue(),"2035-01-02T15:30");
    assert.match((await feed(2)).find(i=>i.item.startsWith("change:")).detail,/15:30/);
    await admin.goto(base+"/admin/cohorts?tab=groups&cohort=1");
    const expand = admin.getByRole("button",{name:/토요일.*확정/});
    await expand.click();
    const place = admin.locator('[name="placeName"]').first();
    await place.fill("새 서점");
    await admin.locator('[name="address"]').first().fill("서울시 새길 1");
    await admin.getByText("장소 저장",{exact:true}).first().click();
    await admin.waitForFunction(()=>document.querySelector('input[name="previousVenue"]')?.value.includes("새 서점"));
    await admin.reload();
    await expand.click();
    assert.equal(await place.inputValue(),"새 서점");
    const reader = await member("reader",390);
    await reader.addInitScript(() => {
      // 기기 구독만 대체하고 실제 서비스 워커 등록과 서버 저장을 검증한다.
      Notification.requestPermission = async () => "granted";
      const sub = {toJSON:()=>({endpoint:"https://fcm.googleapis.com/fcm/send/fixture",keys:{auth:"a".repeat(22),p256dh:"b".repeat(87)}}),
        unsubscribe:async()=>localStorage.removeItem("sub")};
      PushManager.prototype.subscribe = async () => { localStorage.setItem("sub","1"); return sub; };
      PushManager.prototype.getSubscription = async () => localStorage.getItem("sub") ? sub : null;
    });
    await reader.goto(base+"/membership?notice="+noticeId);
    await reader.getByRole("dialog").getByText("이번 모임은 2층이에요.").waitFor();
    await reader.goto(base+"/membership/community");
    const bell = reader.locator(".bell-toggle");
    await bell.getByText("8",{exact:true}).waitFor();
    await bell.click();
    const dialog = reader.getByRole("dialog");
    await dialog.getByText(/1회차 장소 변경/).waitFor();
    await dialog.getByText(/사전 질문이 오늘 마감/).waitFor();
    await dialog.getByText(/실천 기록이 열렸어요/).waitFor();
    await dialog.getByText("공지 읽기").click();
    await dialog.getByText("이번 모임은 2층이에요.").waitFor();
    for (const width of [320,390,430,820,1200,1440]) {
      await reader.setViewportSize({width,height:840});
      if (width===390 || width===1440) await reader.screenshot({path:"outputs/notifications-"+width+".png"});
      assert.ok(await reader.evaluate(()=>{
        const rect = s=>document.querySelector(s).getBoundingClientRect();
        const box=document.querySelector("dialog");
        return document.documentElement.scrollWidth<=innerWidth && box.scrollWidth<=box.clientWidth &&
          (innerWidth>=1200 ? rect(".desktop-nav").left>=rect(".brand-mark").right : rect(".bell-toggle").right<=rect(".brand-mark").left && rect(".brand-mark").right<=rect(".mobile-account-link").left);
      }),"헤더와 알림 가로폭 "+width);
    }
    const gear = dialog.getByRole("button",{name:"푸시 알림 설정"});
    const back = dialog.getByLabel("알림 목록으로 돌아가기");
    assert.equal(await dialog.getByRole("checkbox").count(),0);
    await gear.click();
    await dialog.getByText("푸시 켜기").click();
    await dialog.getByText("푸시 끄기").waitFor();
    assert.equal(await dialog.getByRole("checkbox").count(),10);
    await reader.setViewportSize({width:390,height:840});
    await dialog.getByLabel("내 글에 달린 댓글").click();
    await dialog.getByLabel("사전 질문 마감").click();
    await dialog.getByText("푸시 끄기").waitFor();
    await dialog.getByText("푸시 끄기").scrollIntoViewIfNeeded();
    await reader.screenshot({path:"outputs/push-settings.png"});
    await back.click();
    await dialog.getByText("이번 모임은 2층이에요.").waitFor();
    assert.equal(await dialog.getByRole("checkbox").count(),0);
    const worker = reader.context().serviceWorkers().find(w=>w.url().endsWith("/member-push.js"));
    assert.ok(worker);
    const shown = await worker.evaluate(async () => {
      const results = [];
      self.registration.showNotification = async (title,options)=>results.push(options);
      self.clients.openWindow = async path=>results.push(path);
      for (const [body,href] of [["새 인생책","/membership/community/7"],["글 나눔","/membership/community/8"],
        ["댓글","/membership/community/8?comment=1#comments"],["모임 전날","/my#my-confirmed-group"],["사전 질문","/membership/talk/1/3"],["새 소모임","/membership/activities/7"],["공지","/membership?notice=7"],["모임 변경","/my#my-confirmed-group"],["마감","/membership/talk/1/3"],["실천 기록","/membership/talk/1/2"]]) {
        const push = new PushEvent("push",{data:JSON.stringify({body,href,tag:body})});
        push.waitUntil = () => {};
        self.dispatchEvent(push);
        const click = new Event("notificationclick");
        let pending;
        Object.assign(click,{notification:{data:results.at(-1).data,close(){}},waitUntil(p){pending=p;}});
        self.dispatchEvent(click);
        await pending;
        if(results.at(-1)!==self.location.origin+href) throw Error("알림 이동 실패");
      }
      return results;
    });
    assert.match(shown[0].body,/인생책/);
    assert.match(shown[2].body,/글 나눔/);
    assert.equal(shown.length,20);
    const otherDevice = await login("reader",390);
    await otherDevice.getByRole("dialog",{name:"푸시 알림 안내"}).waitFor();
    await otherDevice.close();
    await reader.reload();
    await reader.waitForLoadState("networkidle");
    assert.equal(await reader.locator("dialog[open]").count(),0);
    await bell.getByText("8",{exact:true}).waitFor();
    await bell.click();
    await gear.click();
    await dialog.getByLabel("사전 질문 마감").waitFor();
    assert.ok(!await dialog.getByLabel("사전 질문 마감").isChecked());
    assert.ok(!await dialog.getByLabel("내 글에 달린 댓글").isChecked());
    assert.ok(await dialog.getByLabel("사전 질문 공개").isChecked());
    await dialog.getByText("푸시 끄기").click();
    await dialog.getByText("푸시 켜기").waitFor();
    assert.equal((await db.query("select * from member_push_devices")).rows.length,0);
    await back.click();
    await dialog.getByText(/데미안/).click();
    await reader.locator("article h1").getByText("테스트 books").waitFor();
    await bell.click();
    await dialog.getByText("모두 읽음").click();
    await reader.locator(".bell-heading button:disabled").waitFor();
    await reader.reload();
    await reader.getByLabel("알림, 읽지 않은 알림 0개").waitFor();
    await bell.click();
    await dialog.getByText("공지 읽기").waitFor();
    assert.equal(await dialog.locator('[data-unread=true]').count(),0);
    await admin.goto(base+"/admin/notices");
    await admin.getByText("공지 삭제",{exact:true}).click();
    await admin.getByText("회원 알림에서도 삭제하기").click();
    await admin.getByText("공지를 삭제했습니다.").waitFor();
    await reader.reload();
    await bell.click();
    await dialog.getByText(/데미안/).waitFor();
    await gear.click();
    await dialog.getByText("푸시 켜기").waitFor();
    await back.click();
    assert.equal(await dialog.getByText("공지 읽기").count(),0);
    assert.deepEqual(pushes,["scheduled","notice","activity","post","post","change","change"]);
    console.log("Chrome 알림 10종, 가이드 일정·운영자 장소 변경, 공지 등록·삭제, 글 등록·이동, 읽음 유지, 푸시 설정과 대상 조회, 320~1440px 통과");
  } finally {
    https.request = originalRequest;
    await browser?.close();
    server.close();
    await Promise.race([app.close(),new Promise(resolve=>setTimeout(resolve,2000))]);
    api.close();
  }
}
