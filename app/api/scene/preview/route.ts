import { PaymentError, paymentError, requireSameOrigin } from "@/lib/payment-http";
import { buildSceneSnapshot, parseSceneSubmission, projectSceneReading } from "@/lib/scene-reports";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const raw = await request.text();
    if (raw.length > 4096) throw new PaymentError("Request too large.", 413);
    const body = JSON.parse(raw) as { quizId?: unknown; answers?: unknown; duelWinner?: unknown };
    const parsed = parseSceneSubmission(body.quizId, body.answers, body.duelWinner);
    if (!parsed.ok) throw new PaymentError(parsed.error);
    const snapshot = buildSceneSnapshot(parsed.quiz, parsed.value);
    return Response.json(
      { ok: true, plans: parsed.quiz.plans, reading: projectSceneReading(snapshot, "free") },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof SyntaxError) return paymentError(new PaymentError("Invalid request."));
    return paymentError(error);
  }
}
