import { listTests } from "@/db/quiz-store";
import { recordTradeoffCutStats } from "@/db/tradeoff-store";
import { PaymentError, paymentError, privateJson, requireSameOrigin } from "@/lib/payment-http";
import { buildTradeoffSnapshot, parseTradeoffSubmission, projectTradeoffReading } from "@/lib/tradeoff-reports";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const raw = await request.text();
    if (raw.length > 8192) throw new PaymentError("Request too large.", 413);
    const body = JSON.parse(raw) as { quizId?: unknown; cuts?: unknown; counterChoices?: unknown };
    const parsed = parseTradeoffSubmission(body.quizId, body.cuts, body.counterChoices);
    if (!parsed.ok) throw new PaymentError(parsed.error);
    if (!(await listTests()).some((t) => t.id === parsed.quiz.id && t.active)) {
      throw new PaymentError("This quiz is unavailable.", 404);
    }
    const snapshot = buildTradeoffSnapshot(parsed.quiz, parsed.value);
    await recordTradeoffCutStats(parsed.quiz.id, parsed.value.cuts, snapshot.survivor.id);
    return privateJson({
      ok: true,
      plans: parsed.quiz.plans,
      reading: projectTradeoffReading(snapshot, "free"),
    });
  } catch (error) {
    if (error instanceof SyntaxError) return paymentError(new PaymentError("Invalid request."));
    return paymentError(error);
  }
}
