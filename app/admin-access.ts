import { getRuntimeEnv } from "@/db/quiz-store";
import { adminRecipient } from "@/lib/admin-mail";
import { adminCookie, adminDB, digest } from "./admin-auth";
import { pbkdf2, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

type LoginEnv = {
  ADMIN_MAILER?: Fetcher;
  ADMIN_LOGIN_RATE_LIMIT?: { limit(options: {key: string}): Promise<{success: boolean}> };
};
const derive = promisify(pbkdf2);
async function passwordHash(password: string, salt = randomBytes(16).toString("hex")) {
  const bytes = await derive(password, salt, 600000, 32, "sha256");
  return salt + ":" + bytes.toString("hex");
}

export async function allowAttempt(request: Request, verify: boolean) {
  const limiter = (getRuntimeEnv() as LoginEnv).ADMIN_LOGIN_RATE_LIMIT;
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  return (await limiter?.limit({key: (verify ? "code:" : "password:") + ip}))?.success;
}

export async function requestCode(email: string, password: string, reset: boolean) {
  const recipient = await adminRecipient(email);
  if (!recipient || password.length > 256) return {error:"credentials"};
  const db = await adminDB();
  const row = await db.prepare("SELECT password FROM admin_accounts WHERE recipient=?")
    .bind(recipient).first<{password:string|null}>();
  const prior = row?.password ?? null;
  if (!reset && (!prior || !password || !timingSafeEqual(Buffer.from(prior),
      Buffer.from(await passwordHash(password, prior.split(":")[0]))))) return {error:"credentials"};
  const id = crypto.randomUUID();
  const code = String(randomInt(1000000)).padStart(6,"0");
  const issued = Date.now();
  const reserved = await db.prepare(`INSERT INTO admin_accounts (recipient,challenge,purpose,proof,issued,attempts)
    VALUES (?,?,?,?,?,0) ON CONFLICT(recipient) DO UPDATE SET challenge=excluded.challenge,
    purpose=excluded.purpose,proof=excluded.proof,issued=excluded.issued,attempts=0
    WHERE (admin_accounts.issued IS NULL OR admin_accounts.issued<=?) AND admin_accounts.password IS ?
    RETURNING recipient`).bind(recipient,id,reset?"reset":"login",digest(id+":"+code),issued,issued-60000,prior).first();
  if (!reserved) return {error:"wait"};
  try {
    const sent = await (getRuntimeEnv() as LoginEnv).ADMIN_MAILER?.fetch(new Request("https://mailer.internal/admin-code", {
      method:"POST", body:JSON.stringify({email,code,id,reset}),
    }));
    if (sent?.status === 204) return {id};
  } catch { /* Never expose mail or credential details. */ }
  await db.prepare("UPDATE admin_accounts SET challenge=NULL,issued=NULL,proof=NULL WHERE challenge=?").bind(id).run();
  return {error:"delivery"};
}

export async function consumeCode(id:string, code:string, newPassword:string|null) {
  if (!/^[a-f0-9-]{36}$/.test(id) || !/^\d{6}$/.test(code)) return null;
  const db = await adminDB();
  const proof = digest(id+":"+code);
  // Claim a valid code once, or count the failed attempt in the same statement.
  const row = await db.prepare(`UPDATE admin_accounts SET attempts=attempts+1,
    proof=CASE WHEN proof=? THEN NULL ELSE proof END
    WHERE challenge=? AND issued>? AND attempts<5 AND proof IS NOT NULL AND purpose=?
    RETURNING proof`).bind(proof,id,Date.now()-300000,newPassword===null?"login":"reset").first<{proof:string|null}>();
  if (row?.proof !== null) return null;
  const password = newPassword === null ? null : await passwordHash(newPassword);
  const token = randomBytes(32).toString("hex");
  const saved = await db.prepare(`UPDATE admin_accounts SET password=COALESCE(?,password),
    session_hash=?,expires=?,challenge=NULL,issued=NULL WHERE challenge=? RETURNING recipient`)
    .bind(password,digest("session:"+token),Date.now()+adminCookie.maxAge*1000,id).first();
  return saved ? token : null;
}
