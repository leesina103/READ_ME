// 3000번 포트가 비어 있을 때 node scripts/test-signup-status.mjs <PGlite의 dist/index.js> <Playwright의 index.mjs>
// 로컬 PostgreSQL에서 상태를 판정하고 인증 서버 응답만 모의합니다. 실제 메일은 보내지 않습니다.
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
const api = createServer(async (req, res) => {
  const path = req.url.split("?")[0];
  calls.push(path);
  let body = "";
  for await (const chunk of req) body += chunk;
  const input = JSON.parse(body || "{}");
  res.setHeader("Content-Type", "application/json");
  if (path === "/rest/v1/rpc/member_signup_status") {
    const result = await db.query("select public.member_signup_status($1,$2) as status", [input.p_email, input.p_name]);
    return res.end(JSON.stringify(result.rows[0].status));
  }
  if (path === "/auth/v1/token" || input.email === "failure@example.test") {
    const code = path === "/auth/v1/token" ? "email_not_confirmed" : "unexpected_failure";
    res.writeHead(400, { "X-Sb-Error-Code": code });
    return res.end(JSON.stringify({ error_code: code, msg: code }));
  }
  res.end("{}");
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
  await db.exec("set role anon");
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", "3000"], {
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + api.address().port, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-test" },
    stdio: ["ignore", "pipe", "inherit"]
  });
  await new Promise((resolve, reject) => {
    next.on("exit", () => reject(new Error("로컬 서버 시작 실패")));
    next.stdout.on("data", data => { if (data.toString().includes("Ready in")) resolve(); });
  });
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await page.routeWebSocket("**/webpack-hmr*", () => {});
  const submit = page.locator("main button[type=submit]");
  const login = page.getByRole("link", { name: "로그인하기", exact: true });
  const fill = async email => {
    await page.locator("main [name=email]").fill(email);
    await page.locator("main [name=password]").fill("LocalTest123!");
    await submit.click();
  };
  for (const [id, message, name = "김리미"] of [
    ["member", "가입 신청서에 적은 이름과 이메일을 다시 확인", "다른이름"],
    ["unknown", "가입 신청서에 적은 이름과 이메일을 다시 확인"],
    ["old", "가입 신청서에 적은 이름과 이메일을 다시 확인"],
    ["pending", "아직 가입 신청을 검토"],
    ["member", "이미 가입된 계정"],
    ["failure", "요청을 처리하지 못했습니다"],
    ["new", "가입 확인 메일을 보냈습니다"],
    ["verify", "인증 메일 다시 보내기"]
  ]) {
    calls.length = 0;
    await page.goto("http://127.0.0.1:3000/signup");
    await page.locator("main [name=displayName]").fill(name);
    await fill(id + "@example.test");
    await page.locator("main [role=status]").filter({ hasText: message }).waitFor({ timeout: 10000 });
    assert.equal(await login.isVisible(), id === "verify" || (id === "member" && name === "김리미"));
    assert.equal(calls.includes("/auth/v1/signup"), ["failure", "new"].includes(id));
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
} finally {
  await browser?.close();
  next?.kill();
  api.close();
  await db.close();
}
