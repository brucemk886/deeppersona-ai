import { getD1, listTests, submitQuiz } from "@/db/quiz-store";
import { ensurePaymentSchema, type ReportRow } from "@/db/payment-store";
import { recordTradeoffCutStats } from "@/db/tradeoff-store";
import { validateEmailAddress } from "@/lib/email-validation";
import { enqueueResultEmail } from "@/lib/result-links";
import { createProfileId, profileCookie, readProfileId } from "@/lib/profile-cookie";
import { PaymentError, paymentError, requireSameOrigin } from "@/lib/payment-http";
import { buildTradeoffSnapshot, parseTradeoffSubmission, projectTradeoffReading } from "@/lib/tradeoff-reports";
import type { TradeoffSnapshot } from "@/lib/tradeoff-types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const raw = await request.text();
    if (raw.length > 8192) throw new PaymentError("Request too large.", 413);
    const body = JSON.parse(raw) as {
      sessionId?: unknown;
      quizId?: unknown;
      cuts?: unknown;
      counterChoices?: unknown;
      email?: unknown;
      marketingConsent?: unknown;
      source?: unknown;
      campaign?: unknown;
    };
    const email = validateEmailAddress(typeof body.email === "string" ? body.email : "");
    if (!email.valid) throw new PaymentError(email.message);
    if (typeof body.sessionId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.sessionId)) {
      throw new PaymentError("Please complete the quiz first.");
    }
    const parsed = parseTradeoffSubmission(body.quizId, body.cuts, body.counterChoices);
    if (!parsed.ok) throw new PaymentError(parsed.error);

    await ensurePaymentSchema();
    const profileId = readProfileId(request) ?? createProfileId();
    const headers = { "set-cookie": profileCookie(profileId), "Cache-Control": "no-store" };

    const existing = await getD1()
      .prepare("SELECT * FROM quiz_reports WHERE session_id = ?")
      .bind(body.sessionId)
      .first<ReportRow>();
    if (existing) {
      if (existing.profile_id !== profileId || existing.test_id !== parsed.quiz.id) {
        throw new PaymentError("This quiz has already been saved.", 409);
      }
      if (existing.email !== email.normalized) {
        throw new PaymentError("This reading is already saved with a different email. Use the original email or start again.", 409);
      }
      const snapshot = JSON.parse(existing.snapshot_json) as TradeoffSnapshot;
      return Response.json(
        { ok: true, reportId: existing.id, plans: parsed.quiz.plans, reading: projectTradeoffReading(snapshot, "free") },
        { headers },
      );
    }

    if (!(await listTests()).some((t) => t.id === parsed.quiz.id && t.active)) {
      throw new PaymentError("This quiz is unavailable.", 404);
    }

    const snapshot = buildTradeoffSnapshot(parsed.quiz, parsed.value);
    if (snapshot.quizId === "love-elimination") snapshot.loveAi = 1;
    const reportId = crypto.randomUUID();
    const compactAnswers: Record<string, number> = {};
    parsed.value.cuts.forEach((cardId, idx) => {
      compactAnswers[`cut_${idx + 1}`] = parsed.quiz.cards.findIndex((c) => c.id === cardId);
    });

    await submitQuiz({
      sessionId: body.sessionId,
      profileId,
      email: email.normalized,
      marketingConsent: body.marketingConsent === true,
      answers: compactAnswers,
      resultType: "choices",
      testId: parsed.quiz.id,
      source: typeof body.source === "string" ? body.source.slice(0, 120) : undefined,
      campaign: typeof body.campaign === "string" ? body.campaign.slice(0, 160) : undefined,
      report: { id: reportId, free: false, snapshotJson: JSON.stringify(snapshot) },
    });
    const emailQueued = await enqueueResultEmail({
      reportId,
      email: email.normalized,
      ip: request.headers.get("cf-connecting-ip") || "local",
    });
    await recordTradeoffCutStats(parsed.quiz.id, parsed.value.cuts, snapshot.survivor.id);

    return Response.json(
      { ok: true, reportId, emailQueued, plans: parsed.quiz.plans, reading: projectTradeoffReading(snapshot, "free") },
      { headers },
    );
  } catch (error) {
    if (error instanceof SyntaxError) return paymentError(new PaymentError("Invalid request."));
    return paymentError(error);
  }
}
