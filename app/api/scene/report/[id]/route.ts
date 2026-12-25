import { ownedReport, reportOrder } from "@/db/payment-store";
import { fulfillSession } from "@/lib/payment-fulfillment";
import { PaymentError, paymentError, privateJson } from "@/lib/payment-http";
import { readProfileId } from "@/lib/profile-cookie";
import { providerConfig } from "@/lib/payment-config";
import { stripeClient } from "@/lib/stripe";
import { isSceneQuizId, publicSceneQuiz } from "@/lib/scene-quizzes";
import { projectSceneReading, scenePlanForAmount } from "@/lib/scene-reports";
import type { SceneAccess, SceneSnapshot } from "@/lib/scene-types";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const report = await ownedReport(id, readProfileId(request), request);
    if (!isSceneQuizId(report.test_id)) throw new PaymentError("Report not found.", 404);
    const quiz = publicSceneQuiz(report.test_id)!;

    let order = await reportOrder(report.id);
    if (new URL(request.url).searchParams.get("sync") === "1" && order?.stripe_session_id && order.status === "pending") {
      try {
        const session = await stripeClient().checkout.sessions.retrieve(order.stripe_session_id);
        if (session.status === "complete") await fulfillSession(session);
        order = await reportOrder(report.id);
      } catch {
        /* Webhook remains the source of truth. */
      }
    }

    const paid = order?.status === "paid" ? scenePlanForAmount(report.test_id, order.amount_cents) : null;
    const access: SceneAccess = paid ?? "free";
    const snapshot = JSON.parse(report.snapshot_json) as SceneSnapshot;

    return privateJson({
      id: report.id,
      quizId: report.test_id,
      access,
      orderStatus: order?.status ?? null,
      checkoutReady: providerConfig("stripe").ready,
      plans: quiz.plans,
      reading: projectSceneReading(snapshot, access),
    });
  } catch (error) {
    return paymentError(error);
  }
}
