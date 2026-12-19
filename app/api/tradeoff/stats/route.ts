import { readTradeoffCrowdStats } from "@/db/tradeoff-store";
import { PaymentError, paymentError } from "@/lib/payment-http";
import { isTradeoffQuizId } from "@/lib/tradeoff-quizzes";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const quizId = new URL(request.url).searchParams.get("quiz") || "";
    if (!isTradeoffQuizId(quizId)) throw new PaymentError("Quiz not found.", 404);
    const stats = await readTradeoffCrowdStats(quizId);
    return Response.json(stats, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (error) {
    return paymentError(error);
  }
}
