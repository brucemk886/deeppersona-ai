import { isAdminRequest } from "@/app/admin-auth";
import { loveSettings } from "@/lib/love-ai";
import { paymentError, privateJson, requireSameOrigin } from "@/lib/payment-http";

export const dynamic = "force-dynamic";

export async function GET(request:Request) {
  if (!await isAdminRequest(request)) return privateJson({error:"Unauthorized"},401);
  try { return privateJson(await loveSettings()); } catch(error){return paymentError(error);}
}

export async function PUT(request:Request) {
  if (!await isAdminRequest(request)) return privateJson({error:"Unauthorized"},401);
  try {
    requireSameOrigin(request);
    const {preferred,guidance}=await request.json() as Record<string, unknown>;
    if ((preferred!=="kie" && preferred!=="off" && preferred!=="deepseek" && preferred!=="gemini") ||
      typeof guidance!=="string" || guidance.length>800) return privateJson({error:"设置无效"},400);
    return privateJson(await loveSettings({preferred,guidance:guidance.trim()}));
  } catch(error){return paymentError(error);}
}
