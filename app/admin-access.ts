import { getD1, getRuntimeEnv } from "@/db/quiz-store";
import { adminRecipient } from "@/lib/admin-mail";
import { hmac } from "./admin-auth";

type LoginEnv = {
  ADMIN_MAILER?: Fetcher;
  ADMIN_LOGIN_RATE_LIMIT?: { limit(options: {key: string}): Promise<{success: boolean}> };
};

export async function allowAttempt(request: Request, verify: boolean) {
  const limiter = (getRuntimeEnv() as LoginEnv).ADMIN_LOGIN_RATE_LIMIT;
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  return (await limiter?.limit({key: (verify ? "code:" : "password:") + ip}))?.success;
}

async function proof(id: string, code: string) {
  const secret = getRuntimeEnv().ADMIN_SESSION_SECRET;
  if (!secret) throw new Error("Missing session configuration");
  return hmac("challenge." + id + "." + code, secret);
}

export async function requestCode(email: string) {
  const recipient = await adminRecipient(email);
  if (!recipient) return { error: "credentials" };
  const db = getD1();
  await db.prepare(`CREATE TABLE IF NOT EXISTS admin_login_codes (
    recipient TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, proof TEXT NOT NULL,
    issued INTEGER NOT NULL, attempts INTEGER NOT NULL
  )`).run();
  const id = crypto.randomUUID();
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  const issued = Date.now();
  const row = await db.prepare(`INSERT INTO admin_login_codes VALUES (?, ?, ?, ?, 0)
    ON CONFLICT(recipient) DO UPDATE SET id=excluded.id, proof=excluded.proof, issued=excluded.issued, attempts=0
    WHERE admin_login_codes.issued <= ? RETURNING id`)
    .bind(recipient, id, await proof(id, code), issued, issued - 60000).first();
  if (!row) return {error: "wait"};
  try {
    const sent = await (getRuntimeEnv() as LoginEnv).ADMIN_MAILER?.fetch(new Request("https://mailer.internal/admin-code", {
      method: "POST", body: JSON.stringify({email, code, id}),
    }));
    if (sent?.status === 204) return {id};
  } catch { /* Return a generic error without exposing the address or code. */ }
  await db.prepare("DELETE FROM admin_login_codes WHERE id=?").bind(id).run();
  return {error: "delivery"};
}

export async function consumeCode(id: string, code: string) {
  if (!/^[a-f0-9-]{36}$/.test(id) || !/^\d{6}$/.test(code)) return false;
  const value = await proof(id, code);
  // One atomic update consumes a successful code even on simultaneous submissions.
  const result = await getD1().prepare(`UPDATE admin_login_codes
    SET attempts=attempts+1, proof=CASE WHEN proof=? THEN '' ELSE proof END
    WHERE id=? AND issued>? AND attempts<5 AND proof<>'' RETURNING proof`)
    .bind(value, id, Date.now() - 300000).first<{proof:string}>();
  return result?.proof === "";
}
