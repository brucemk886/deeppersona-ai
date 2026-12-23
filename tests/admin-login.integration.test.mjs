import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Miniflare } from "miniflare";
import { adminRecipient } from "../lib/admin-mail.ts";

test("admin password requires an allowed mailbox and one atomic, short-lived code", async () => {
  const email = "admin@example.test";
  const digest = createHash("sha256").update(email).digest("hex");
  assert.equal(await adminRecipient(email), null);
  const recipients = readFileSync("lib/admin-mail.ts","utf8").match(/[a-f0-9]{64}/g);
  assert.equal(new Set(recipients).size, 2);
  // Substitute one mailbox in memory only. Never contact an actual recipient.
  const modules = ["index.js", ...readdirSync("dist/server",{recursive:true}).filter(p => p.endsWith(".js") && p !== "index.js")]
    .map(p => {
      const path = resolve("dist/server",p);
      return { type:"ESModule", path, contents:readFileSync(path,"utf8").replaceAll(recipients[0],digest) };
    });
  const sent = [];
  const mf = new Miniflare({host:"127.0.0.1",port:0, inspectorPort:0, modules, modulesRoot:resolve("dist/server"),
    compatibilityDate:"2026-05-22", compatibilityFlags:["nodejs_compat"], d1Databases:["DB"],
    bindings:{ADMIN_PASSWORD:"local-only",ADMIN_SESSION_SECRET:"local-session"},
    ratelimits:{ADMIN_LOGIN_RATE_LIMIT:{simple:{limit:5,period:60}}},
    serviceBindings:{ADMIN_MAILER:async req => { sent.push(await req.json()); return new Response(null,{status:204}); }},
    outboundService:()=>new Response(null,{status:503}),
  });
  try {
    const base = (await mf.ready).origin;
    const post = (data,cookie="",ip="192.0.2.1") => mf.dispatchFetch(base+"/api/admin/login", {
      method:"POST",headers:{origin:base,cookie,"cf-connecting-ip":ip},redirect:"manual",body:new URLSearchParams(data),
    });
    const login = {username:"admin",password:"local-only",email};
    const location = r => r.headers.get("location");
    const challenge = r => r.headers.get("set-cookie").split(";")[0];
    assert.match(location(await post({...login,email:"other@example.test"})),/credentials/);
    assert.match(location(await post({...login,password:"bad"})),/credentials/);
    assert.equal(sent.length,0);
    const start = await post(login);
    assert.match(location(start),/step=verify/);
    assert.doesNotMatch(start.headers.get("set-cookie"),/deeppersona_admin=/);
    assert.match(location(await post(login)),/wait/);
    assert.equal(sent.length,1);
    const verify = {step:"verify",code:sent[0].code};
    assert.match(location(await post(verify)),/error=code/);
    const results = await Promise.all([post(verify,challenge(start)),post(verify,challenge(start))]);
    const success = results.filter(r=>location(r)===base+"/admin");
    assert.equal(success.length,1);
    assert.match(success[0].headers.get("set-cookie"),/deeppersona_admin=.*Max-Age=43200/);
    const db = await mf.getD1Database("DB");
    const expire = () => db.prepare("UPDATE admin_login_codes SET issued=0").run();
    await expire();
    const expired = await post(login);
    await expire();
    assert.match(location(await post({step:"verify",code:sent[1].code},challenge(expired))),/error=code/);
    assert.match(location(await post(login)),/error=limit/);
    const stamp = String(Math.floor(Date.now()/1000));
    const old = createHmac("sha256","local-session").update("admin."+stamp).digest("hex");
    assert.equal((await mf.dispatchFetch(base+"/api/tests?all=1",{headers:{cookie:"deeppersona_admin="+stamp+"."+old}})).status,401);
  } finally { await mf.dispose(); }
});
