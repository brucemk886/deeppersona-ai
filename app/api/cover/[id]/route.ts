import { isAdminRequest } from "@/app/admin-auth";
import { ensureQuizSchema, getD1 } from "@/db/quiz-store";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const missing = () => new Response(null, { status: 404 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return missing();
  await ensureQuizSchema();
  const row = await getD1()
    .prepare(
      "SELECT c.bytes,t.active FROM quiz_home_covers c JOIN quiz_tests t ON t.id=c.test_id WHERE c.image_id=?",
    )
    .bind(id)
    .first<{ bytes: ArrayBuffer | number[]; active: number }>();
  if (!row || (!row.active && !(await isAdminRequest(request))))
    return missing();
  return new Response(new Uint8Array(row.bytes), {
    headers: {
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-cache",
      Vary: "Cookie",
    },
  });
}
