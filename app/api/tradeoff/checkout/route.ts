import { clearExpiredCheckout, ownedReport, reportOrder, saveCheckoutSession } from "@/db/payment-store";
import { createTradeoffOrder, switchTradeoffPlan } from "@/db/tradeoff-store";
import { getRuntimeEnv } from "@/db/quiz-store";
import { fulfillSession } from "@/lib/payment-fulfillment";
import { PaymentError, paymentError, privateJson, requireSameOrigin } from "@/lib/payment-http";
import { readProfileId } from "@/lib/profile-cookie";
import { providerConfig } from "@/lib/payment-config";
import { LEGACY_REFUND_POLICY, orderRefundPolicy } from "@/lib/refund-policy";
import { checkoutOrigin, stripeClient } from "@/lib/stripe";
import { isTradeoffQuizId, publicTradeoffQuiz } from "@/lib/tradeoff-quizzes";
import { isTradeoffPlanId, tradeoffPlanForAmount } from "@/lib/tradeoff-reports";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const body = (await request.json()) as { reportId?: unknown; plan?: unknown };
    if (typeof body.reportId !== "string") throw new PaymentError("Choose a report first.");
    if (!isTradeoffPlanId(body.plan)) throw new PaymentError("Choose a plan first.");
    const plan = body.plan;

    const report = await ownedReport(body.reportId, readProfileId(request), request);
    if (!isTradeoffQuizId(report.test_id)) throw new PaymentError("Report not found.", 404);
    const quiz = publicTradeoffQuiz(report.test_id)!;

    const limiter = getRuntimeEnv().CHECKOUT_RATE_LIMIT;
    if (limiter && !(await limiter.limit({ key: `checkout:${report.profile_id}` })).success) {
      return new Response(
        JSON.stringify({ error: "Too many checkout attempts. Please wait one minute and try again." }),
        { status: 429, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": "60" } },
      );
    }

    const config = providerConfig("stripe");
    if (!config.ready) throw new PaymentError("Checkout is not available yet. Please try again later.", 503);
    const livemode = !config.sandbox;

    let order = await reportOrder(report.id);
    if (order?.status === "paid") return privateJson({ url: `/reports/${report.id}` });
    if (order?.status === "refunded") {
      throw new PaymentError("This purchase was refunded. Take the quiz again to purchase a new report.", 409);
    }
    if (order && Boolean(order.livemode) !== livemode) {
      throw new PaymentError("Please take the quiz again in this payment environment.", 409);
    }

    const stripe = stripeClient();
    const origin = checkoutOrigin(request);
    const successUrl = `${origin}/reports/${report.id}?payment=success`;
    if (!order) order = await createTradeoffOrder(report.id, quiz.id, plan, livemode);

    if (order.stripe_session_id) {
      const existing = await stripe.checkout.sessions.retrieve(order.stripe_session_id);
      if (existing.status === "complete") {
        await fulfillSession(existing);
        return privateJson({ url: successUrl });
      }
      if (existing.status === "open" && tradeoffPlanForAmount(quiz.id, order.amount_cents) === plan && existing.url) {
        return privateJson({ url: existing.url });
      }
      if (existing.status === "open") await stripe.checkout.sessions.expire(existing.id);
      await clearExpiredCheckout(order, existing.id, "payment_orders");
      order = (await reportOrder(report.id))!;
    }

    if (tradeoffPlanForAmount(quiz.id, order.amount_cents) !== plan) {
      order = await switchTradeoffPlan(order, quiz.id, plan);
    }
    if (order.status === "paid") return privateJson({ url: `/reports/${report.id}` });
    if (order.amount_cents !== quiz.plans[plan].cents) {
      throw new PaymentError("The price has changed. Refresh this page before purchasing.", 409);
    }

    const refundPolicy = await orderRefundPolicy(order.id);
    const metadata = {
      order_id: order.id,
      report_id: report.id,
      test_id: quiz.id,
      plan,
      refund_policy: refundPolicy,
    };

    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        customer_email: report.email,
        client_reference_id: order.id,
        metadata,
        payment_intent_data: { metadata },
        custom_text: {
          submit: {
            message:
              refundPolicy === LEGACY_REFUND_POLICY
                ? "This order retains our original 14-day refund request policy. Details: https://deeppersonaai.com/refunds/legacy-2026-09"
                : "Digital report for entertainment and self-reflection. No refunds after successful delivery for change of mind. Exceptions apply for delivery failure, duplicate charges, material misdescription and legal rights. Details: https://deeppersonaai.com/refunds",
          },
        },
        line_items: [
          {
            price_data: {
              currency: order.currency,
              unit_amount: order.amount_cents,
              product_data: { name: `${quiz.title} — ${quiz.plans[plan].name}` },
            },
            quantity: 1,
          },
        ],
        success_url: successUrl,
        cancel_url: `${origin}/reports/${report.id}?payment=cancelled`,
      },
      { idempotencyKey: `payment_orders-${order.id}-${order.attempt}` },
    );

    await saveCheckoutSession(order, session.id, "payment_orders");
    if (!session.url) throw new PaymentError("Unable to open checkout.", 503);
    return privateJson({ url: session.url });
  } catch (error) {
    return paymentError(error);
  }
}
