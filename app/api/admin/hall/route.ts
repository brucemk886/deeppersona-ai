import { isAdminRequest } from "@/app/admin-auth";
import { getHall, editHall } from "@/db/hall";
import {
  paymentError,
  privateJson,
  requireSameOrigin,
} from "@/lib/payment-http";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAdminRequest(request)))
    return privateJson({ error: "Unauthorized" }, 401);
  try {
    return privateJson({ cards: await getHall() });
  } catch (e) {
    return paymentError(e);
  }
}
export async function PUT(request: Request) {
  if (!(await isAdminRequest(request)))
    return privateJson({ error: "Unauthorized" }, 401);
  try {
    requireSameOrigin(request);
    const raw = await request.text();
    if (raw.length > 600000)
      return privateJson({ error: "文件过大，请分批导入。" }, 413);
    const data = JSON.parse(raw);
    return privateJson({ cards: await editHall(data?.rows, data?.before) });
  } catch (e) {
    return e instanceof SyntaxError
      ? privateJson({ error: "无效数据" }, 400)
      : paymentError(e);
  }
}
