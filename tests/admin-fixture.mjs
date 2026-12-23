import { randomBytes, createHmac } from "node:crypto";

export async function adminSession(db,secret) {
  const token=randomBytes(32).toString("hex");
  const hash=createHmac("sha256",secret).update("session:"+token).digest("hex");
  await db.prepare("CREATE TABLE IF NOT EXISTS admin_accounts (recipient TEXT PRIMARY KEY,session_hash TEXT,expires INTEGER)").run();
  await db.prepare("INSERT OR REPLACE INTO admin_accounts VALUES ('fixture',?,?)").bind(hash,Date.now()+43200000).run();
  return "deeppersona_admin="+token;
}
