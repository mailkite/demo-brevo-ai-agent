// Fires a signed sample `email.received` event at the local agent server — exactly
// the shape MailKite's delivery worker POSTs (note the `auth` block is right there,
// not something you dig out of raw headers). Run `node server.mjs` first, then this.
import { createHmac } from "node:crypto";

const SECRET = process.env.MAILKITE_WEBHOOK_SECRET ?? "whsec_demo_secret";
const URL = process.env.HOOK_URL ?? "http://localhost:3000/hooks/agent";

const event = {
  id: "msg_2Hk9DEMO",
  type: "email.received",
  from: { address: "ada@example.com" },
  to: [{ address: "agent@yourco.dev" }],
  subject: "Re: invoice #1042",
  text: "Looks good — approved!",
  html: "<p>Looks good — approved!</p>",
  threadId: "<a1b2c3@mail.example.com>",
  // The field the Brevo path makes you reconstruct from raw Headers. Here it's given.
  auth: { spf: "pass", dkim: "pass", dmarc: "pass", spam: "ham" },
};

const rawBody = JSON.stringify(event);
const t = Date.now(); // milliseconds — same unit MailKite's delivery worker signs with
const v1 = createHmac("sha256", SECRET).update(`${t}.${rawBody}`).digest("hex");

const res = await fetch(URL, {
  method: "POST",
  headers: { "content-type": "application/json", "x-mailkite-signature": `t=${t},v1=${v1}` },
  body: rawBody,
});
console.log(`POST ${URL} → ${res.status} ${await res.text()}`);
