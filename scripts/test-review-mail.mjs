import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { POST } from "../app/api/webhooks/tally-review/route.ts";

const secret = randomUUID();
process.env.TALLY_REVIEW_SIGNING_SECRET = secret;
process.env.RESEND_API_KEY = "test";
process.env.INTERVIEW_ADMIN_EMAIL = "admin@example.test";

for (const [event, session, period, title, label] of [
  ["session", 2, "midpoint", "중간", "중간 후기"],
  ["session", "2", null, "2회차", "2회차"],
  ["session", "1", "midpoint", "1회차", "1회차"],
  ["cohort", "", null, "기수 전체", "기수 전체"],
  ["party", "", null, "파티", "파티"]
]) {
  const fields = Object.entries({ event, session, period, cohort: "1" })
    .map(([label, value]) => ({ type: "HIDDEN_FIELDS", label, value }));
  const body = JSON.stringify({
    eventType: "FORM_RESPONSE",
    data: { formId: "pbQKJb", submissionId: randomUUID(), createdAt: new Date().toISOString(), fields }
  });
  const signature = createHmac("sha256", secret).update(body).digest("base64");
  let mail;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    mail = JSON.parse(options.body);
    return Response.json({ id: "test" });
  };
  const response = await POST(new Request("http://localhost/api/webhooks/tally-review", {
    method: "POST", body, headers: { "tally-signature": signature }
  }));
  assert.equal(response.status, 200);
  assert.equal(mail.from, "READ ME <notifications@readmebook.kr>");
  assert.equal(mail.reply_to, "readmebook.kr@gmail.com");
  assert.deepEqual(mail.to, ["admin@example.test"]);
  assert.equal(mail.subject, `[READ ME] 1기 · ${title} 후기 접수`);
  assert.ok(mail.text.split("\n").includes(`후기: ${label}`));
  console.log(mail.subject, `후기: ${label}`);
}
