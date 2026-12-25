import { getD1 } from "./quiz-store";
import { ensurePaymentSchema, reportOrder, type OrderRow } from "./payment-store";
import { CURRENT_REFUND_POLICY } from "@/lib/refund-policy";
import { publicSceneQuiz } from "@/lib/scene-quizzes";
import type { ScenePlanId } from "@/lib/scene-types";
import { PaymentError } from "@/lib/payment-http";

function scenePlanCents(quizId: string, plan: ScenePlanId): number {
  const quiz = publicSceneQuiz(quizId);
  if (!quiz) throw new PaymentError("This quiz is unavailable.", 404);
  return quiz.plans[plan].cents;
}

export async function createSceneOrder(
  reportId: string,
  quizId: string,
  plan: ScenePlanId,
  livemode: boolean,
): Promise<OrderRow> {
  await ensurePaymentSchema();
  const existing = await reportOrder(reportId);
  if (existing) return existing;
  const cents = scenePlanCents(quizId, plan);
  const id = crypto.randomUUID();
  await getD1().batch([
    getD1()
      .prepare("INSERT OR IGNORE INTO payment_orders (id, report_id, amount_cents, livemode) VALUES (?, ?, ?, ?)")
      .bind(id, reportId, cents, livemode ? 1 : 0),
    getD1()
      .prepare("INSERT OR IGNORE INTO payment_order_policies (order_id, version) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM payment_orders WHERE id = ?)")
      .bind(id, CURRENT_REFUND_POLICY, id),
  ]);
  return (await reportOrder(reportId))!;
}

export async function switchScenePlan(order: OrderRow, quizId: string, plan: ScenePlanId): Promise<OrderRow> {
  const cents = scenePlanCents(quizId, plan);
  await getD1()
    .prepare(
      `UPDATE payment_orders SET amount_cents = ?, stripe_session_id = NULL, attempt = attempt + 1,
      status = 'pending', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status NOT IN ('paid', 'refunded')`,
    )
    .bind(cents, order.id)
    .run();
  return (await reportOrder(order.report_id))!;
}
