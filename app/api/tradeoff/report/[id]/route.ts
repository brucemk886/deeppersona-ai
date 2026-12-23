import { ownedReport, reportOrder } from "@/db/payment-store";
import { fulfillSession } from "@/lib/payment-fulfillment";
import { loveReflection } from "@/lib/love-ai";
import { requireSameOrigin, PaymentError, paymentError, privateJson } from "@/lib/payment-http";
import { readProfileId } from "@/lib/profile-cookie";
import { providerConfig } from "@/lib/payment-config";
import { stripeClient } from "@/lib/stripe";
import { isTradeoffQuizId, publicTradeoffQuiz } from "@/lib/tradeoff-quizzes";
import { projectTradeoffReading, tradeoffPlanForAmount } from "@/lib/tradeoff-reports";
import type { TradeoffAccess, TradeoffSnapshot } from "@/lib/tradeoff-types";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
export function GET(request:Request, context:Context) { return read(request,context,false); }
export function POST(request:Request, context:Context) { return read(request,context,true); }

async function read(request:Request,{params}:Context,create:boolean) {
  if (create) {
    try { requireSameOrigin(request); } catch(error){return paymentError(error);}
    const intent = await request.json().catch(()=>null) as {generate?:boolean}|null;
    if (intent?.generate!==true) return privateJson({error:"Confirmation required"},400);
  }
  try {
    const { id } = await params;
    const report = await ownedReport(id, readProfileId(request), request);
    if (!isTradeoffQuizId(report.test_id)) throw new PaymentError("Report not found.", 404);
    const quiz = publicTradeoffQuiz(report.test_id)!;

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

    const paid = order?.status === "paid" ? tradeoffPlanForAmount(report.test_id, order.amount_cents) : null;
    const access: TradeoffAccess = paid ?? "free";
    const snapshot = JSON.parse(report.snapshot_json) as TradeoffSnapshot;

    if (create && !paid) return privateJson({error:"Paid access required"},403);
    const reflection = paid && report.test_id==="love-elimination"
      ? await loveReflection(report.id,snapshot,create).catch(()=>({status:"failed"})) : null;
    if (create) {
      const latest = await reportOrder(report.id);
      if (latest?.status!=="paid" || latest.id!==order?.id) return privateJson({error:"Access changed"},403);
      return privateJson({reflection});
    }
    return privateJson({
      reflection,
      id: report.id,
      quizId: report.test_id,
      access,
      orderStatus: order?.status ?? null,
      checkoutReady: providerConfig("stripe").ready,
      plans: quiz.plans,
      reading: projectTradeoffReading(snapshot, access),
    });
  } catch (error) {
    return paymentError(error);
  }
}
