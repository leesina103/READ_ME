// 3000번 포트가 비어 있을 때 node scripts/test-signup-status.mjs <PGlite의 dist/index.js> <Playwright의 index.mjs>
// 로컬 PostgreSQL에서 상태를 판정하고 메일과 인증 서버 응답을 모의합니다. 실제 메일은 보내지 않습니다.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const { chromium } = await import(pathToFileURL(process.argv[3]).href);
const db = new PGlite();
const calls = [];
let lastCode;
const api = createServer(async (req, res) => {
  const path = req.url.split("?")[0];
  calls.push(path);
  let body = "";
  for await (const chunk of req) body += chunk;
  const input = JSON.parse(body || "{}");
  res.setHeader("Content-Type", "application/json");
  if (path === "/frame") {
    res.setHeader("Content-Type", "text/html");
    return res.end('<iframe src="http://127.0.0.1:3000/login"></iframe>');
  }
  const user = { id: "00000000-0000-4000-8000-000000000003", email: "new@example.test" };
  if (path === "/auth/v1/otp") {
    if (input.email === "failure@example.test") {
      res.statusCode = 400;
      return res.end('{"msg":"발송 실패"}');
    }
    lastCode = "01234567";
    assert.equal(input.data.readme_signup, true);
    await db.query("insert into auth.users(id,email,raw_user_meta_data) values (3,$1,$2) on conflict do nothing", [input.email, input.data]);
    return res.end("{}");
  }
  if (path === "/auth/v1/verify") {
    if (input.token !== lastCode || input.email !== user.email || input.type !== "email") {
      res.statusCode = 403;
      return res.end('{"msg":"인증 실패"}');
    }
    await db.exec("update auth.users set email_confirmed_at=now() where id=3");
    return res.end(JSON.stringify({ access_token: "test", refresh_token: "test", expires_in: 3600, user }));
  }
  const rpc = path.split("/").pop();
  if (["request_member_code", "try_member_code", "confirm_member_code", "member_proof_user"].includes(rpc)) {
    const args = [input.p_email, input.p_name, input.p_challenge ?? input.p_hash];
    if (rpc === "confirm_member_code") args.push(input.p_user === user.id ? 3 : null,input.p_proof);
    const result = await db.query("select public." + rpc + "(" + args.map((_, i) => "$" + (i+1)).join(",") + ") as status", args);
    return res.end(JSON.stringify(rpc === "member_proof_user" && result.rows[0].status === 3 ? user.id : result.rows[0].status));
  }
  if (path === "/auth/v1/admin/users/" + user.id) {
    assert.equal(input.password, "LocalTest123!");
    await db.query("update auth.users set encrypted_password='저장됨',raw_app_meta_data=$1 where id=3", [input.app_metadata]);
    return res.end(JSON.stringify(user));
  }
  if (path === "/auth/v1/user") return res.end(JSON.stringify(user));
  if (path === "/rest/v1/profiles") {
    return res.end(JSON.stringify((await db.query("select full_name, display_name, cohort, onboarding_completed_at from profiles where id=3")).rows));
  }
  if (path === "/auth/v1/token") {
    if (input.email === user.email && input.password === "LocalTest123!") {
      return res.end(JSON.stringify({ access_token: "test", refresh_token: "test", expires_in: 3600, user }));
    }
    const code = "email_not_confirmed";
    res.writeHead(400, { "X-Sb-Error-Code": code });
    return res.end(JSON.stringify({ error_code: code, msg: code }));
  }
  res.end("[]");
});

let next, browser;
try {
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users(id int primary key, email text, email_confirmed_at timestamptz);
    create table member_invitations(name text, email text, claimed_by int, claimed_at timestamptz);
    create table membership_applications(name text, email text, status text, archived_at timestamptz);
    insert into auth.users values (1,'verify@example.test',null),(2,'member@example.test',now());
    insert into member_invitations select '김리미',email,id,now() from auth.users;
    insert into member_invitations values ('김리미','new@example.test',null,null),('김리미','failure@example.test',null,null);
    insert into membership_applications values ('김리미','pending@example.test','pending',null),('김리미','old@example.test','pending',now());
  `);
  await db.exec(await readFile("supabase/migrations/20261216020810_member_signup_status.sql", "utf8"));
  await db.exec(`
    create schema private; create role service_role;
    create function public.is_member_invited(text,text) returns boolean language sql as 'select false';
    alter table auth.users add column raw_user_meta_data jsonb, add column raw_app_meta_data jsonb, add column encrypted_password text;
    alter table member_invitations add column id bigint generated always as identity primary key;
    alter table member_invitations add column cohort text default '2기';
    create table profiles(id int primary key,full_name text,display_name text,cohort text);
    alter table profiles add column onboarding_completed_at timestamptz;
    create table guide_invitations(id int,token_hash text, expires_at timestamptz,claimed_by int,revoked_at timestamptz);
    create table guide_accounts(user_id int,status text);
  `);
  const guide = await readFile("supabase/migrations/20261022082058_guide_roles.sql", "utf8");
  await db.exec(guide.slice(guide.indexOf("create or replace function public.handle_new_user"), guide.indexOf("create function public.my_guide_status")));
  await db.exec("create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user()");
  await db.exec(await readFile("supabase/migrations/20261217063939_verify_member_before_signup.sql", "utf8").then(sql => sql.replaceAll("uuid","int")));
  await db.exec("set role anon");
  await assert.rejects(db.exec("select public.request_member_code('new@example.test','김리미','session')"), /permission denied/);
  await db.exec("reset role");
  const bypass = "insert into auth.users values (4,'new@example.test',null,'{\"display_name\":\"김리미\"}')";
  await assert.rejects(db.exec(bypass), /member_verification_required/);
  await db.exec(`insert into guide_invitations values(1,encode(sha256(convert_to('guide','UTF8')),'hex'),now()+interval '1 hour',null,null);
    insert into auth.users values(5,'guide@example.test',null,'{"display_name":"가이드","guide_token":"guide"}')`);
  assert.equal((await db.query("select status from guide_accounts")).rows[0].status, "pending");

  const attempt = "select public.try_member_code('failure@example.test','김리미','session') as result";
  await db.exec("begin; select public.request_member_code('failure@example.test','김리미','session')");
  await db.exec("update private.member_signup_codes set user_id=2");
  for (let i = 1; i <= 5; i++) assert.equal((await db.query(attempt)).rows[0].result, true);
  assert.equal((await db.query(attempt)).rows[0].result, false);
  await db.exec("update private.member_signup_codes set attempts=0, sent_at=now()-interval '11 minutes'");
  assert.equal((await db.query(attempt)).rows[0].result, false);
  await db.exec("rollback");
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", "3000"], {
    env: { ...process.env, SUPABASE_SECRET_KEY: "test-secret", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + api.address().port, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-test" },
    stdio: ["ignore", "pipe", "inherit"]
  });
  await new Promise((resolve, reject) => {
    next.on("exit", () => reject(new Error("로컬 서버 시작 실패")));
    next.stdout.on("data", data => { if (data.toString().includes("Ready in")) resolve(); });
  });
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  page.setDefaultTimeout(20000);
  await page.routeWebSocket("**/webpack-hmr*", () => {});
  const submit = page.locator("main button[type=submit]:not([name=resend])");
  const login = page.getByRole("link", { name: "로그인하기", exact: true });
  const fill = async email => {
    await page.locator("main [name=email]").fill(email);
    if (page.url().includes("/login")) await page.locator("main [name=password]").fill("LocalTest123!");
    else assert.equal(await page.locator("main [name=password]").count(), 0);
    await submit.click();
  };
  for (const [id, message, name = "김리미"] of [
    ["member", "가입 신청서에 적은 이름과 이메일을 다시 확인", "다른이름"],
    ["unknown", "가입 신청서에 적은 이름과 이메일을 다시 확인"],
    ["old", "가입 신청서에 적은 이름과 이메일을 다시 확인"],
    ["pending", "아직 가입 신청을 검토"],
    ["member", "이미 가입된 계정"],
    ["failure", "인증번호를 보내지 못했어요"],
    ["new", "인증번호를 보냈어요"],
    ["verify", "인증 메일 다시 보내기"]
  ]) {
    calls.length = 0;
    await page.setViewportSize({ width: id === "member" ? 1280 : 390, height: 900 });
    await page.goto("http://127.0.0.1:3000/signup");
    await page.locator("main [name=displayName]").fill(name);
    await fill(id + "@example.test");
    await page.locator("main [role=status]").filter({ hasText: message }).waitFor({ timeout: 10000 });
    assert.equal(await login.isVisible(), id === "verify" || (id === "member" && name === "김리미"));
    assert.ok(!calls.includes("/auth/v1/signup") && !calls.includes("/auth/v1/admin/users"));
    if (id === "new") {
      const code = page.locator("main [name=code]");
      await page.getByRole("button", { name: "인증번호 다시 받기" }).click();
      await page.getByText("1분에 한 번", { exact: false }).waitFor();
      await db.exec("update private.member_signup_codes set sent_at=now()-interval '2 minutes' where email='new@example.test'");
      await page.reload();
      await page.locator("main [name=displayName]").fill(name);
      await fill(id + "@example.test");
      await code.fill("00000000");
      await submit.click();
      await page.getByText("인증번호가 맞지", { exact: false }).waitFor();
      assert.equal(await page.locator("main [name=password]").count(), 0);
      await code.fill(lastCode);
      await submit.click();
      await page.locator("main [name=password]").fill("LocalTest123!");
      assert.equal((await db.query("select count(*)::int n from profiles where id=3")).rows[0].n,0);
      assert.equal((await db.query("select claimed_by from member_invitations where email='new@example.test'")).rows[0].claimed_by,null);
      await assert.rejects(db.exec(`update auth.users set encrypted_password='test',raw_app_meta_data='{"readme_finish":"wrong"}' where id=3`),/member_verification_required/);
      await assert.rejects(db.exec(bypass), /member_verification_required/);
      await db.exec("begin; update member_invitations set claimed_at=now() where email='new@example.test'");
      const proof = await page.locator("main [name=proof]").inputValue();
      await assert.rejects(db.query("update auth.users set encrypted_password='test',raw_app_meta_data=$1 where id=3", [{readme_finish:proof}]),/member_verification_required/);
      await db.exec("rollback");
      await submit.click();
      await page.waitForURL(url => url.pathname === "/login");
      await page.getByText("회원가입을 마쳤어요", { exact: false }).waitFor();
      assert.equal((await db.query("select claimed_by from member_invitations where email='new@example.test'")).rows[0].claimed_by, 3);
      assert.equal((await db.query("select count(*)::int as n from private.member_signup_codes where email='new@example.test'")).rows[0].n, 0);
      assert.deepEqual((await db.query("select raw_user_meta_data from auth.users where id=3")).rows[0].raw_user_meta_data, { display_name: "김리미" });
      await fill("new@example.test");
      await page.waitForURL("**/onboarding");
      await page.getByText("김리미님,", { exact: false }).waitFor();
      await page.reload();
      await page.getByRole("heading", { name: "모임에서 사용할 닉네임을 정해 주세요" }).waitFor();
      await page.context().clearCookies();
      console.log("가입 후 로그인 및 닉네임 설정 화면 재진입 확인");
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log(id, message);
  }
  await login.click();
  await page.waitForURL("**/login");
  await fill("verify@example.test");
  await page.getByRole("button", { name: "인증 메일 다시 보내기" }).click();
  await page.getByText("인증 메일을 다시 보냈습니다.", { exact: false }).waitFor();
  assert.ok(calls.includes("/auth/v1/resend"));
  console.log("로그인과 인증 메일 재발송 확인 완료");
  const site = "http://127.0.0.1:3000";
  await db.exec("update profiles set onboarding_completed_at=now() where id=3");
  for (const [requested, expected] of [["/about?from=login", "/about?from=login"], ["/\\other.invalid", "/my"]]) {
    await page.context().clearCookies();
    await page.goto(site + "/login?next=" + encodeURIComponent(requested));
    await fill("new@example.test");
    await page.waitForURL(site + expected, { timeout: 15000 });
    assert.equal(page.url(), site + expected);
  }
  await page.context().clearCookies();
  for (const path of ["/login", "/admin/applications", "/interview/apply/manage/test"]) {
    const result = await page.request.get(site + path, { maxRedirects: 0 });
    assert.equal(result.headers()["content-security-policy"], "frame-ancestors 'none'");
    assert.equal(result.headers()["x-frame-options"], "DENY");
    if (path.includes("/manage/")) {
      assert.equal(result.headers()["referrer-policy"], "no-referrer");
      assert.equal(result.headers()["x-robots-tag"], "noindex, nofollow");
    }
  }
  const blocked = page.waitForEvent("console", { predicate: msg => /frame-ancestors|X-Frame-Options/i.test(msg.text()), timeout: 10000 });
  await page.goto("http://127.0.0.1:" + api.address().port + "/frame");
  await blocked;
  assert.equal(await page.frameLocator("iframe").locator("form").count(), 0);
  console.log("로그인 이동, 관리자·예약 관리 응답, 외부 화면 삽입 차단 확인");
} finally {
  await browser?.close();
  next?.kill();
  api.close();
  await db.close();
}
