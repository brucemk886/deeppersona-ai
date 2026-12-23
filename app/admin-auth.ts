import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getD1, getRuntimeEnv } from "@/db/quiz-store";
import { createHmac } from "node:crypto";

export const adminCookie = { name: "deeppersona_admin", maxAge: 43200 };

export function digest(value: string) {
  const secret = getRuntimeEnv().ADMIN_SESSION_SECRET;
  if (!secret) throw new Error("Admin session secret missing");
  return createHmac("sha256", secret).update(value).digest("hex");
}

export async function adminDB() {
  const db = getD1();
  await db.prepare(`CREATE TABLE IF NOT EXISTS admin_accounts (
    recipient TEXT PRIMARY KEY, password TEXT, session_hash TEXT, expires INTEGER,
    challenge TEXT, purpose TEXT, proof TEXT, issued INTEGER, attempts INTEGER
  )`).run();
  return db;
}

function session(request: Request) {
  return request.headers.get("cookie")?.match(/(?:^|;\s*)deeppersona_admin=([^;]+)/)?.[1];
}

async function valid(token?: string) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const db = await adminDB();
  return !!await db.prepare("SELECT 1 FROM admin_accounts WHERE session_hash=? AND expires>?")
    .bind(digest("session:" + token), Date.now()).first();
}

export async function revoke(request: Request) {
  const token = session(request);
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    const db = await adminDB();
    await db.prepare("UPDATE admin_accounts SET session_hash=NULL WHERE session_hash=?")
      .bind(digest("session:" + token)).run();
  }
}

export function isAdminRequest(request: Request) {
  return valid(session(request));
}

export async function requireAdmin(returnTo = "/admin") {
  if (!await valid((await cookies()).get(adminCookie.name)?.value)) {
    redirect("/admin/login?return_to=" + encodeURIComponent(returnTo));
  }
}
