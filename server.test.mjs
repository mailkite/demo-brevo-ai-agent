import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { MailKite } from "mailkite";
import { verifySignature } from "./raw-server.mjs";
import { reconstructVerdict } from "./brevo-contrast/handler.mjs";

const SECRET = "whsec_test";
const body = JSON.stringify({ type: "email.received" });
const t = 1_750_000_000_000; // ms since epoch — the unit MailKite signs with
const sign = (secret, ts, raw) =>
  `t=${ts},v1=${createHmac("sha256", secret).update(`${ts}.${raw}`).digest("hex")}`;

test("accepts a valid signature within tolerance", () => {
  assert.equal(verifySignature(sign(SECRET, t, body), body, SECRET, t + 10_000), true);
});

test("rejects a wrong secret", () => {
  assert.equal(verifySignature(sign("whsec_other", t, body), body, SECRET, t + 10_000), false);
});

test("rejects a tampered body", () => {
  assert.equal(verifySignature(sign(SECRET, t, body), body + " ", SECRET, t + 10_000), false);
});

test("rejects a stale timestamp (replay)", () => {
  assert.equal(verifySignature(sign(SECRET, t, body), body, SECRET, t + 3_600_000), false);
});

test("rejects malformed headers", () => {
  assert.equal(verifySignature("v1=deadbeef", body, SECRET, t), false);
  assert.equal(verifySignature(undefined, body, SECRET, t), false);
});

test("SDK and raw implementations agree on a fresh valid signature", () => {
  const nowMs = Date.now();
  const header = sign(SECRET, nowMs, body);
  assert.equal(MailKite.verifyWebhook(header, body, SECRET), true);
  assert.equal(verifySignature(header, body, SECRET, nowMs), true);
  assert.equal(MailKite.verifyWebhook(header, body + "x", SECRET), false);
});

// ── The Brevo contrast, made concrete ────────────────────────────────────────
// MailKite hands the agent event.auth. Brevo hands it raw Headers, so you grep the
// verdict yourself (brevo-contrast/handler.mjs). These two tests show why that grep
// is a shaky basis for a *trust* decision: it works on one relay's header format and
// silently scores a genuinely-authenticated email as untrusted on another's.

test("Brevo grep: works on a canonical Authentication-Results line", () => {
  const headers = {
    "Authentication-Results": "mx.google.com; spf=pass; dkim=pass; dmarc=pass",
  };
  assert.deepEqual(reconstructVerdict(headers), { spf: true, dkim: true, dmarc: true });
});

test("Brevo grep: silently scores a real SPF pass as untrusted on another relay's format", () => {
  // Outlook/Exchange emit `Received-SPF: Pass (...)` with no "spf=pass" token. SPF
  // genuinely passed — but the grep the post warns about returns false, so an
  // autonomous agent would treat a legitimate sender as untrusted. This is the rot.
  const headers = {
    "Received-SPF": "Pass (protection.outlook.com: domain of example.com designates 1.2.3.4 as permitted sender)",
  };
  assert.equal(reconstructVerdict(headers).spf, false); // a real pass, scored untrusted
});
