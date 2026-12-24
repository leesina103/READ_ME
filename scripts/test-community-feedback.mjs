// 3000 포트를 비우고 Chrome과 기존 알림 테스트 환경에서 node scripts/test-notifications.mjs --browser --feedback
import assert from "node:assert/strict";

export async function checkPermissions(db, asUser) {
  const [{id}] = await asUser(1,"select create_community_post('writing','권한','본문','','','') as id");
  const save = (n, action, comment=null, text="댓글") =>
    asUser(n,"select save_community_feedback($1,$2,$3,$4)",[id,action,comment,text]);
  const read = (n,page) => asUser(n,"select * from community_comments($1,$2)",[id,page]);
  await save(1,"react");
  await save(1,"react");
  await save(2,"undo");
  const [total] = await asUser(2,"select * from community_counts($1)",[[id]]);
  assert.deepEqual(total,{post_id:id,comments:0,hearts:1,reacted:false});
  await assert.rejects(asUser(2,"select * from private.community_empathy"),{code:"42501"});
  await assert.rejects(save(3,"react"),{code:"42501"});
  await assert.rejects(save(3,"add"),{code:"42501"});
  for (const value of ["  ","가".repeat(1001)]) await assert.rejects(save(1,"add",null,value),{code:"23514"});
  for(let i=0;i<21;i++) await save(1,"add",null,String(i));
  const rows = await read(2,1);
  assert.equal(rows.length,20);
  assert.equal(rows[0].content,"20");
  assert.equal((await read(2,2)).length,1);
  assert.equal((await read(3,1)).length,0);
  for(const action of ["edit","delete"]) await assert.rejects(save(2,action,rows[0].id),{code:"42501"});
  await asUser(1,"select delete_community_post($1)",[id]);
  for(const name of ["community_comments","community_empathy"])
    assert.equal((await db.query("select * from private."+name)).rows.length,0);
  console.log("공감 중복·명단 보호, 댓글 권한·분량·페이지, 게시글 삭제 시 정리 통과");
}

export async function checkBrowser(base,member) {
  const author = await member("admin",1280);
  const reader = await member("reader",320);
  const exact = (scope,text) => scope.getByText(text,{exact:true});
  for(const category of ["books","writing"]) {
    const list = base+"/membership/community?tab="+category;
    await author.goto(list);
    await exact(author,"글쓰기").click();
    if(category==="books") {
      await author.locator('[name="bookTitle"]').fill("데미안");
      await author.locator('[name="bookAuthor"]').fill("헤르만 헤세");
    }
    const title = "테스트 "+category;
    await author.locator('[name="title"]').fill(title);
    const body = author.locator('[name="content"]');
    await body.fill("가".repeat(5001));
    await exact(author,"5,000 / 5,000").waitFor();
    await body.fill("본문입니다");
    await exact(author,"5 / 5,000").waitFor();
    await exact(author,"글 등록하기").click();
    await author.locator("article h1").waitFor();
    await exact(author.locator("article"),"수정").click();
    await exact(author,"5 / 5,000").waitFor();
    await body.fill("수정한 본문");
    await exact(author,"6 / 5,000").waitFor();
    await exact(author,"수정 내용 저장").click();
    await exact(author,"수정한 본문").waitFor();
    await reader.goto(list);
    await exact(reader,title).click();
    const area = reader.locator("#comments");
    const heart = area.locator("button[aria-pressed]");
    await heart.click();
    await exact(area,"공감 1").waitFor();
    await area.getByLabel("댓글 작성").fill("제 생각도 그래요");
    await exact(area,"댓글 등록").click();
    await exact(area,"제 생각도 그래요").waitFor();
    await reader.reload();
    await exact(area,"제 생각도 그래요").waitFor();
    assert.equal(await heart.getAttribute("aria-pressed"),"true");
    assert.ok(await reader.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const articleUrl = author.url();
    await author.goto(list);
    const bell = author.locator(".bell-toggle");
    const dialog = author.locator('dialog[aria-label="회원 알림"]');
    const comment = dialog.locator(".bell-row").filter({hasText:"독서친구님이 내 글에 댓글을 남겼어요"});
    const empathy = dialog.locator(".bell-row").filter({hasText:"누군가 내 글에 공감했어요"});
    await bell.click();
    await empathy.waitFor();
    assert.equal(await comment.getAttribute("data-unread"),"true");
    assert.ok(!(await empathy.innerText()).includes("독서친구"));
    await comment.click();
    await author.waitForURL(articleUrl+"#comments");
    await author.reload();
    await bell.click();
    await dialog.locator('.bell-row[data-unread="false"]').filter({hasText:"내 글에 댓글을 남겼어요"}).waitFor();
    await empathy.click();
    await dialog.waitFor({state:"hidden"});
    await exact(author,"제 생각도 그래요").waitFor();
    assert.equal(await author.locator("#comments article button").count(),0);
    await exact(area,"수정").click();
    await area.getByLabel("댓글 수정").fill("다시 읽고 남긴 댓글");
    await exact(area,"저장").click();
    await exact(area,"다시 읽고 남긴 댓글").waitFor();
    await reader.goto(list);
    await exact(reader,"공감 1 · 댓글 1").waitFor();
    await exact(reader,title).click();
    await exact(area,"다시 읽고 남긴 댓글").waitFor();
    const confirmed = reader.waitForEvent("dialog").then(dialog=>dialog.accept());
    await reader.waitForLoadState("load");
    await exact(area,"삭제").click();
    await confirmed;
    await exact(area,"댓글 0").waitFor();
    await heart.click();
    await exact(area,"공감 0").waitFor();
    await reader.reload();
    await exact(area,"공감 0").waitFor();
    await exact(area,"댓글 0").waitFor();
    assert.equal(await area.locator("article").count(),0);
    await bell.click();
    await comment.waitFor({state:"detached"});
    await empathy.waitFor({state:"detached"});
    await author.getByLabel("알림 닫기").click();
    console.log(category,"작성·수정 글자 수, 공감·취소, 댓글 작성·수정·삭제·재조회 및 목록 집계 통과");
  }
}
