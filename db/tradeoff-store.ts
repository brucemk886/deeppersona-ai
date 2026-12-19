import { getD1 } from "./quiz-store";
import { ensurePaymentSchema, reportOrder, type OrderRow } from "./payment-store";
import { CURRENT_REFUND_POLICY } from "@/lib/refund-policy";
import { publicTradeoffQuiz } from "@/lib/tradeoff-quizzes";
import type { TradeoffCrowdStats, TradeoffPlanId } from "@/lib/tradeoff-types";
import { PaymentError } from "@/lib/payment-http";

function planCents(quizId: string, plan: TradeoffPlanId): number {
  const quiz = publicTradeoffQuiz(quizId);
  if (!quiz) throw new PaymentError("This quiz is unavailable.", 404);
  return quiz.plans[plan].cents;
}

let statsReady: Promise<void> | undefined;
export function ensureTradeoffStatsSchema(): Promise<void> {
  if (!statsReady) {
    statsReady = getD1()
      .prepare(
        `CREATE TABLE IF NOT EXISTS tradeoff_card_stats (
          quiz_id TEXT NOT NULL,
          card_id TEXT NOT NULL,
          plays INTEGER NOT NULL DEFAULT 0,
          kept_late INTEGER NOT NULL DEFAULT 0,
          survived INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (quiz_id, card_id)
        )`,
      )
      .run()
      .then(() => undefined)
      .catch((error) => {
        statsReady = undefined;
        throw error;
      });
  }
  return statsReady;
}

export async function recordTradeoffCutStats(quizId: string, cuts: string[], survivorId: string): Promise<void> {
  try {
    await ensureTradeoffStatsSchema();
    const db = getD1();
    const lateThreshold = Math.floor(cuts.length / 2);
    const statements = [
      ...cuts.map((cardId, idx) =>
        db
          .prepare(
            `INSERT INTO tradeoff_card_stats (quiz_id, card_id, plays, kept_late, survived)
             VALUES (?, ?, 1, ?, 0)
             ON CONFLICT(quiz_id, card_id) DO UPDATE SET
               plays = plays + 1,
               kept_late = kept_late + excluded.kept_late`,
          )
          .bind(quizId, cardId, idx >= lateThreshold ? 1 : 0),
      ),
      db
        .prepare(
          `INSERT INTO tradeoff_card_stats (quiz_id, card_id, plays, kept_late, survived)
           VALUES (?, ?, 1, 1, 1)
           ON CONFLICT(quiz_id, card_id) DO UPDATE SET
             plays = plays + 1,
             kept_late = kept_late + 1,
             survived = survived + 1`,
        )
        .bind(quizId, survivorId),
    ];
    await db.batch(statements);
  } catch {
    /* Aggregate crowd stats are strictly best-effort and must never block results. */
  }
}

export async function readTradeoffCrowdStats(quizId: string): Promise<TradeoffCrowdStats> {
  try {
    await ensureTradeoffStatsSchema();
    const rows = await getD1()
      .prepare("SELECT card_id, plays, kept_late FROM tradeoff_card_stats WHERE quiz_id = ?")
      .bind(quizId)
      .all<{ card_id: string; plays: number; kept_late: number }>();
    const totalPlays = rows.results.reduce((max, row) => Math.max(max, Number(row.plays || 0)), 0);
    // Only display live percentages once enough real plays exist (>= 50); never fabricate numbers.
    if (totalPlays < 50) return { totalPlays, keptLaterPct: {} };
    const keptLaterPct: Record<string, number> = {};
    for (const row of rows.results) {
      if (row.plays > 0) {
        keptLaterPct[row.card_id] = Math.round((Number(row.kept_late) / Number(row.plays)) * 100);
      }
    }
    return { totalPlays, keptLaterPct };
  } catch {
    return { totalPlays: 0, keptLaterPct: {} };
  }
}

// Tradeoff quizzes reuse payment_orders with amount_cents mapping to basic vs full plan,
// so existing Stripe webhooks, fulfillment, refunds, and email delivery work seamlessly.
export async function createTradeoffOrder(
  reportId: string,
  quizId: string,
  plan: TradeoffPlanId,
  livemode: boolean,
): Promise<OrderRow> {
  await ensurePaymentSchema();
  const existing = await reportOrder(reportId);
  if (existing) return existing;
  const cents = planCents(quizId, plan);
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

export async function switchTradeoffPlan(order: OrderRow, quizId: string, plan: TradeoffPlanId): Promise<OrderRow> {
  const cents = planCents(quizId, plan);
  await getD1()
    .prepare(
      `UPDATE payment_orders SET amount_cents = ?, stripe_session_id = NULL, attempt = attempt + 1,
      status = 'pending', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status NOT IN ('paid', 'refunded')`,
    )
    .bind(cents, order.id)
    .run();
  return (await reportOrder(order.report_id))!;
}
