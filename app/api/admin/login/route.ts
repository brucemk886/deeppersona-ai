import { adminCookie, revoke } from "@/app/admin-auth";
import { allowAttempt, consumeCode, requestCode } from "@/app/admin-access";

const challenge = "deeppersona_login_challenge";

function cookie(request: Request, name: string, value: string, age: number) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return name + "=" + value + "; Path=/; Max-Age=" + age + "; HttpOnly; SameSite=Strict" + secure;
}

function move(request: Request, path: string) {
  return new Response(null, {status: 303, headers: {
    Location: new URL(path, request.url).href, "Cache-Control": "no-store",
  }});
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, {status:403});
  const form = await request.formData();
  const verify = form.get("step") === "verify";
  const reset = form.get("mode") === "reset";
  const suffix = (reset ? "&mode=reset" : "") + (verify ? "&step=verify" : "");
  const fail = (error: string) => move(request, "/admin/login?error=" + error + suffix);
  try {
    if (!await allowAttempt(request, verify)) return fail("limit");
    if (!verify) {
      const result = await requestCode(String(form.get("email")).trim().toLowerCase(), String(form.get("password") || ""), reset);
      if (!result.id) return fail(result.error || "delivery");
      const response = move(request, "/admin/login?step=verify" + (reset ? "&mode=reset" : ""));
      response.headers.append("Set-Cookie", cookie(request, challenge, result.id, 300));
      return response;
    }
    const id = request.headers.get("cookie")?.match(/(?:^|;\s*)deeppersona_login_challenge=([^;]+)/)?.[1];
    const password = reset ? String(form.get("newPassword") || "") : null;
    if (password !== null && (password.length < 12 || password.length > 256 || password !== form.get("confirm"))) return fail("password");
    const token = id && await consumeCode(id, String(form.get("code")).trim(), password);
    if (!token) return fail("code");
    const response = move(request, "/admin");
    response.headers.append("Set-Cookie", cookie(request, challenge, "", 0));
    response.headers.append("Set-Cookie", cookie(request, adminCookie.name, token, adminCookie.maxAge));
    return response;
  } catch { return fail("unavailable"); }
}

async function clear(request: Request, response: Response) {
  await revoke(request);
  for (const name of [adminCookie.name, challenge]) response.headers.append("Set-Cookie", cookie(request, name, "", 0));
  return response;
}

export function DELETE(request: Request) {
  return clear(request, Response.json({ok:true}));
}

export function GET(request: Request) {
  return clear(request, move(request, "/admin/login"));
}
