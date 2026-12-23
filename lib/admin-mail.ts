// Exact normalized addresses only. Never expose the recipients in the login UI.
const allowed = new Set([
  "96f471b90d793a2c3da7ec69eb2318e5563eda7bd668c51db456315fdb2283d9",
  "eff3afe4fad6ea02b2e873788ca7135b50332a167fd59388239fd8d6612d5606",
]);

export async function adminRecipient(email: string) {
  if (!email || email.length > 254) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  const id = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  return allowed.has(id) ? id : null;
}

// Private service binding only. No public route or workers.dev endpoint.
export async function sendLoginMail(request: Request, env: { RESEND_API_KEY?: string; REPORT_EMAIL_FROM?: string }) {
  if (request.method !== "POST" || request.url !== "https://mailer.internal/admin-code") return new Response(null, { status: 404 });
  if (!env.RESEND_API_KEY || !env.REPORT_EMAIL_FROM) return new Response(null, { status: 503 });
  try {
    const { email, code, id, reset } = await request.json() as {email:string;code:string;id:string;reset:boolean};
    if (typeof email !== "string" || !await adminRecipient(email) ||
        typeof code !== "string" || !/^\d{6}$/.test(code) || !/^[a-f0-9-]{36}$/.test(id)) {
      return new Response(null, { status: 400 });
    }
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json", "Idempotency-Key": "login/" + id },
      body: JSON.stringify({
        from: env.REPORT_EMAIL_FROM, to: [email], subject: reset ? "DeepPersona AI 后台设置密码验证码" : "DeepPersona AI 后台登录验证码",
        text: (reset ? "此验证码可设置或重置后台密码，仅在您主动申请时使用。验证码为 " : "本次登录验证码为 ") + code + "，5 分钟内有效，仅可使用一次。请勿转发。若非本人操作，请立即更换后台密码。",
      }),
      signal: AbortSignal.timeout(10000),
    });
    return new Response(null, { status: sent.ok ? 204 : 502 });
  } catch {
    return new Response(null, { status: 502 });
  }
}
