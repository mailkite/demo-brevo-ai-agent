// CONTRAST (not the MailKite path — a faithful sketch of the Brevo one).
// Brevo Inbound Parsing POSTs { items: [...] }. Each item carries the body and a
// Headers field, but NO normalized auth verdict: SpamScore is an rspamd float, and
// the SPF/DKIM results live only as raw header lines. So before an autonomous agent
// can decide how much to trust a sender, it has to reconstruct the verdict by
// string-matching headers. This file is that reconstruction — and a demonstration
// of why it's a shaky foundation for a *trust* decision.
//
// See ../server.mjs for the one field (event.auth) that replaces all of it, and
// ../server.test.mjs for the test where this grep scores a legitimately
// SPF-authenticated email as untrusted.

// Grep a verdict out of Brevo's raw Headers. Looks fine in a demo; rots quietly,
// because the header format varies by upstream relay and a regex over headers an
// attacker partly controls is a weak basis for trust.
export function reconstructVerdict(headers) {
  const raw = typeof headers === "string" ? headers : JSON.stringify(headers ?? "");
  return {
    spf: /spf=pass/i.test(raw),
    dkim: /dkim=pass/i.test(raw),
    dmarc: /dmarc=pass/i.test(raw),
  };
}

// A Brevo inbound webhook handler: iterate items[], rebuild the verdict per item,
// then run the agent and reply through the *separate* transactional send API
// (In-Reply-To / References are yours to set for threading).
export async function handleBrevoInbound(body, { runAgent, sendTransactional }) {
  for (const item of body.items ?? []) {
    const task = item.ExtractedMarkdownMessage ?? item.RawTextBody ?? "";
    const verdict = reconstructVerdict(item.Headers); // <-- the work event.auth removes

    const answer = await runAgent({
      task,
      from: item.From?.Address,
      trusted: verdict.spf && verdict.dmarc,
    });

    // Reply is a different product surface; set threading headers yourself.
    await sendTransactional({ to: item.From?.Address, ...answer });
  }
}
