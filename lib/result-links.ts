import { getD1, getRuntimeEnv } from '@/db/quiz-store';
import { ensurePaymentSchema } from '@/db/payment-store';
import { tokenHash } from '@/lib/report-email';

// Private links for saved results that have not been paid for yet.
// Kept apart from `report_emails` (paid delivery) so its resend, cooldown and "already delivered" rules are unaffected.
//   result   - sent once, right after a quiz is saved
//   handoff  - never emailed; carries a result from an in-app browser to Safari/Chrome
// Follow-up and marketing email is not sent from here. beehiiv does that (lib/beehiiv-sync.ts).
const HOUR = 3600000;
const DAY = 24 * HOUR;
export const RESULT_LINK_TTL = 180 * DAY;
export const HANDOFF_TTL = DAY;
const MAX_PER_IP_HOUR = 30;
const MAX_PER_EMAIL_DAY = 5;
const MAX_HANDOFFS_PER_REPORT_DAY = 40;

const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');

async function withinLimit(bucket: string, max: number, ttl: number) {
  const row = await getD1().prepare(`INSERT INTO report_email_limits (bucket, hits, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1 RETURNING hits`).bind(bucket, Date.now() + ttl).first<{ hits: number }>();
  return (row?.hits ?? 0) <= max;
}

/** Queue the "here is your saved result" email. Never throws: a mail problem must not block the result. */
export async function enqueueResultEmail(input: { reportId: string; email: string; ip: string }): Promise<boolean> {
  try {
    await ensurePaymentSchema();
    const now = Date.now();
    const emailHash = await tokenHash(input.email.toLowerCase());
    if (!await withinLimit(`result-ip:${Math.floor(now / HOUR)}:${await tokenHash(input.ip)}`, MAX_PER_IP_HOUR, 2 * HOUR)) return false;
    if (!await withinLimit(`result-email:${Math.floor(now / DAY)}:${emailHash}`, MAX_PER_EMAIL_DAY, 2 * DAY)) return false;
    const token = randomToken();
    const result = await getD1().prepare(`INSERT OR IGNORE INTO result_links (id, report_id, kind, token_hash, token, status, next_attempt, created_at, expires_at)
      VALUES (?, ?, 'result', ?, ?, 'pending', ?, ?, ?)`)
      .bind(`result-${input.reportId}`, input.reportId, await tokenHash(token), token, now, now, now + RESULT_LINK_TTL).run();
    return Boolean(result.meta?.changes);
  } catch { return false; }
}

/** Short-lived link for moving a result to another browser. The caller must already have access to the report. */
export async function createHandoffToken(reportId: string): Promise<string | null> {
  const now = Date.now();
  if (!await withinLimit(`handoff:${Math.floor(now / DAY)}:${reportId}`, MAX_HANDOFFS_PER_REPORT_DAY, 2 * DAY)) return null;
  const token = randomToken();
  await getD1().prepare(`INSERT INTO result_links (id, report_id, kind, token_hash, status, created_at, expires_at)
    VALUES (?, ?, 'handoff', ?, 'link', ?, ?)`).bind(crypto.randomUUID(), reportId, await tokenHash(token), now, now + HANDOFF_TTL).run();
  return token;
}

export async function findResultLink(hash: string) {
  return getD1().prepare('SELECT report_id, expires_at FROM result_links WHERE token_hash = ? AND expires_at > ?')
    .bind(hash, Date.now()).first<{ report_id: string; expires_at: number }>();
}

type Job = { id: string; report_id: string; token: string; attempts: number; email: string; snapshot_json: string; order_status: string | null };
type Snapshot = { quizTitle?: string; test?: { title?: string }; survivor?: { label?: string }; archetype?: { name?: string; oneLiner?: string } };

const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function message(job: Job, origin: string) {
  let snap: Snapshot = {};
  try { snap = JSON.parse(job.snapshot_json) as Snapshot; } catch { /* Use the generic copy. */ }
  const quiz = snap.quizTitle || snap.test?.title || 'Your quiz';
  const kept = snap.survivor?.label;
  const type = snap.archetype?.name;
  const line = snap.archetype?.oneLiner;
  const link = `${origin}/api/report-access?token=${job.token}`;
  const paragraphs = [
    ...(kept ? [`The one card you kept: ${kept}.`] : []),
    ...(type ? [line ? `${type}: ${line}` : type] : []),
    'This private link opens your saved result in any browser for 180 days. Keep it to yourself.',
  ];
  const ignore = 'If you did not take this quiz, you can ignore this email.';
  const legal = 'DeepPersona AI is operated by NEXUS FRONTIER LLC. For entertainment and self-reflection, ages 18+.';
  return {
    subject: `Your ${quiz} result is saved`,
    text: `${quiz}\n\n${paragraphs.join('\n\n')}\n\nOpen my result: ${link}\n\n${ignore}\nSupport: bruce@deeppersonaai.com\n${legal}`,
    html: `<h1>${escape(quiz)}</h1>${paragraphs.map(p => `<p>${escape(p)}</p>`).join('')}<p><a href="${escape(link)}">Open my result</a></p><p>${ignore}</p><p>${legal}</p>`,
  };
}

// Runs after paid report emails in the same cron, so paid delivery always gets the mail quota first.
export async function processResultEmails() {
  const env = getRuntimeEnv();
  if (!env.RESEND_API_KEY || !env.REPORT_EMAIL_FROM) return;
  await ensurePaymentSchema();
  const db = getD1();
  const now = Date.now();
  const finish = (id: string, status: string, error: string | null) =>
    db.prepare('UPDATE result_links SET status = ?, error = ?, lease_until = 0 WHERE id = ?').bind(status, error, id).run();

  await db.prepare("DELETE FROM result_links WHERE kind = 'handoff' AND expires_at < ?").bind(now).run();
  const jobs = await db.prepare(`SELECT l.*, r.email, r.snapshot_json, o.status AS order_status
    FROM result_links l JOIN quiz_reports r ON r.id = l.report_id LEFT JOIN payment_orders o ON o.report_id = l.report_id
    WHERE l.status IN ('pending', 'retry') AND l.next_attempt <= ? AND l.lease_until < ? AND l.kind = 'result'
    ORDER BY l.created_at LIMIT 30`).bind(now, now).all<Job>();

  for (const job of jobs.results) {
    const claimed = await db.prepare(`UPDATE result_links SET lease_until = ?, attempts = attempts + 1
      WHERE id = ? AND lease_until < ? AND status IN ('pending', 'retry')`).bind(Date.now() + 60000, job.id, now).run();
    if (!claimed.meta?.changes) continue;
    try {
      // Buyers get the paid delivery email instead.
      if (job.order_status === 'paid' || job.order_status === 'refunded') { await finish(job.id, 'skipped', 'already_purchased'); continue; }
      await new Promise(resolve => setTimeout(resolve, 550));
      const origin = new URL(env.APP_URL || 'https://deeppersonaai.com').origin;
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `result/${job.id}` },
        body: JSON.stringify({ from: env.REPORT_EMAIL_FROM, to: [job.email], reply_to: 'bruce@deeppersonaai.com', ...message(job, origin) }),
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error(`resend_http_${response.status}`);
      const result = await response.json() as { id?: string };
      if (!result.id) throw new Error('resend_missing_id');
      await db.prepare("UPDATE result_links SET status = 'accepted', resend_id = ?, sent_at = ?, lease_until = 0, error = NULL WHERE id = ?")
        .bind(result.id, Date.now(), job.id).run();
    } catch (error) {
      const reason = error instanceof Error && /^resend_/.test(error.message) ? error.message : 'send_failed';
      // About four hours of retries, well inside Resend's 24-hour idempotency window.
      const exhausted = job.attempts >= 7;
      await db.prepare('UPDATE result_links SET status = ?, error = ?, next_attempt = ?, lease_until = 0 WHERE id = ?')
        .bind(exhausted ? 'failed' : 'retry', reason, Date.now() + Math.min(HOUR, 60000 * 2 ** job.attempts), job.id).run();
    }
  }
}
