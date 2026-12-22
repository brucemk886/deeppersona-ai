import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { buildSync } from "esbuild";
import { Miniflare } from "miniflare";
import Stripe from "stripe";

const cuts = ["spark", "loyalty", "depth", "freedom", "wealth", "public", "humor", "future", "calm"];
const counterChoices = { swap: "hold", crack: "bend", habit: "voice" };

test("unpaid results open in another browser and get one result email", async (t) => {
  const secret = "whsec_result_links_fixture";
  // One mock plays Stripe and Resend.
  const mock = `
    const sessions = new Map(), intents = new Map(); let mails = [], failNext = 0;
    export default { async fetch(request) {
      const url = new URL(request.url), id = url.pathname.split('/').at(-1);
      if (url.pathname === '/__mails') { const m = mails; mails = []; return Response.json(m); }
      if (url.pathname === '/__fail') { failNext = 1; return new Response('ok'); }
      if (url.pathname === '/__session') { const s = await request.json(); sessions.set(s.id, s); return new Response('ok'); }
      if (url.pathname === '/__intent') { const i = await request.json(); intents.set(i.id, i); return new Response('ok'); }
      if (url.pathname.startsWith('/__session/')) return Response.json(sessions.get(id));
      if (url.hostname === 'api.resend.com') {
        if (failNext) { failNext = 0; return Response.json({}, { status: 500 }); }
        mails.push({ key: request.headers.get('idempotency-key'), ...(await request.json()) });
        return Response.json({ id: 'mail_' + crypto.randomUUID() });
      }
      if (request.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
        const f = new URLSearchParams(await request.text()), sid = 'cs_test_' + crypto.randomUUID();
        const s = { id: sid, object: 'checkout.session', mode: 'payment', status: 'open', livemode: false,
          amount_total: Number(f.get('line_items[0][price_data][unit_amount]')), currency: 'usd', client_reference_id: f.get('client_reference_id'),
          metadata: { order_id: f.get('metadata[order_id]') }, payment_status: 'unpaid', payment_intent: null, url: 'https://checkout.stripe.com/c/pay/' + sid };
        sessions.set(sid, s); return Response.json(s);
      }
      if (url.pathname.startsWith('/v1/checkout/sessions/')) return Response.json(sessions.get(id));
      if (url.pathname.startsWith('/v1/payment_intents/')) return Response.json(intents.get(id));
      return Response.json({}, { status: 404 });
    }};`;
  const mailer = buildSync({
    stdin: { contents: "import { processResultEmails } from './lib/result-links'; export default { async fetch() { await processResultEmails(); return new Response('ok'); } }", resolveDir: process.cwd() },
    bundle: true, write: false, format: "esm", platform: "browser", external: ["cloudflare:workers"],
  }).outputFiles[0].text;
  const flags = { compatibilityDate: "2026-05-22", compatibilityFlags: ["nodejs_compat"], d1Databases: { DB: "result-links-db" }, outboundService: "mock" };
  const mail = { RESEND_API_KEY: "re_fixture", REPORT_EMAIL_FROM: "DeepPersona AI <reports@example.com>" };
  const mf = new Miniflare({ host: "127.0.0.1", port: 0, inspectorPort: 0, workers: [
    { name: "app", modulesRoot: resolve("dist/server"), ...flags,
      modules: ["index.js", ...readdirSync("dist/server", { recursive: true }).filter((p) => p.endsWith(".js") && p !== "index.js")]
        .map((p) => ({ type: "ESModule", path: resolve("dist/server", p) })),
      bindings: { PAYMENT_PROVIDER: "stripe", STRIPE_SECRET_KEY: "sk_test_fixture", STRIPE_WEBHOOK_SECRET: secret },
      ratelimits: { CHECKOUT_RATE_LIMIT: { simple: { limit: 30, period: 60 } } } },
    { name: "mock", modules: true, script: mock, compatibilityDate: "2026-05-22" },
    { name: "mailer", modules: true, script: mailer, ...flags, bindings: mail },
  ] });

  try {
    const base = new URL(await mf.ready).origin;
    const db = await mf.getD1Database("DB", "app");
    const service = await mf.getWorker("mock");
    const run = async () => { await (await mf.getWorker("mailer")).fetch("http://mailer/"); return (await service.fetch("http://mock/__mails")).json(); };
    const call = async (path, { cookie, body, origin = base, headers = {} } = {}) => {
      const res = await fetch(base + path, { redirect: "manual", method: body === undefined ? "GET" : "POST",
        headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { origin, "content-type": "application/json" }), ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, headers: res.headers, data };
    };
    let ip = 0;
    const save = async (email, extra = {}, address = `10.0.0.${++ip}`) => {
      const res = await call("/api/tradeoff/submit", { body: { sessionId: crypto.randomUUID(), quizId: "love-elimination", cuts, counterChoices, email, ...extra }, headers: { "cf-connecting-ip": address } });
      assert.equal(res.status, 200, JSON.stringify(res.data));
      return { ...res.data, cookie: res.headers.get("set-cookie").split(";")[0] };
    };
    // A second browser starts with no cookies at all.
    const openElsewhere = async (path) => {
      const res = await call(path);
      assert.equal(res.status, 303, JSON.stringify(res.data));
      return { location: res.headers.get("location"), cookie: res.headers.get("set-cookie").split(";")[0] };
    };
    const linkIn = (message) => message.text.match(/https:\/\/deeppersonaai\.com(\/api\/report-access\?token=[a-f0-9]{64})/)[1];

    await t.test("the emailed link opens the unpaid result in a new browser, without unlocking anything", async () => {
      const r = await save("reader@deeppersonaai.com");
      assert.equal(r.emailQueued, true);
      assert.equal((await call(`/api/tradeoff/report/${r.reportId}`)).status, 401, "no link, no access");
      const mails = await run();
      assert.equal(mails.length, 1);
      assert.deepEqual(mails[0].to, ["reader@deeppersonaai.com"]);
      assert.match(mails[0].subject, /10-Card Love Cut/);
      assert.match(mails[0].text, /The one card you kept/);
      assert.equal((await run()).length, 0, "sent once");
      const other = await openElsewhere(linkIn(mails[0]));
      assert.equal(other.location, `/reports/${r.reportId}`);
      const view = await call(`/api/tradeoff/report/${r.reportId}`, { cookie: other.cookie });
      assert.equal(view.status, 200);
      assert.equal(view.data.access, "free");
      assert.ok(view.data.reading.sections.filter((s) => s.locked).every((s) => s.body === undefined));
      const stranger = await save("other@deeppersonaai.com");
      assert.equal((await call(`/api/tradeoff/report/${stranger.reportId}`, { cookie: other.cookie })).status, 401, "one link opens one report");
      await run();
    });

    await t.test("TikTok handoff: open in Safari, pay there, and the report unlocks", async () => {
      const r = await save("tiktok@deeppersonaai.com");
      assert.equal((await call("/api/report-handoff", { body: { reportId: r.reportId } })).status, 401, "only the owner can create one");
      assert.equal((await call("/api/report-handoff", { cookie: r.cookie, body: { reportId: r.reportId }, origin: "https://evil.example" })).status, 403);
      const handoff = await call("/api/report-handoff", { cookie: r.cookie, body: { reportId: r.reportId } });
      assert.equal(handoff.status, 200);
      const safari = await openElsewhere(handoff.data.path);
      const checkout = await call("/api/tradeoff/checkout", { cookie: safari.cookie, body: { reportId: r.reportId, plan: "basic" } });
      assert.equal(checkout.status, 200, JSON.stringify(checkout.data));
      const session = await (await service.fetch("http://mock/__session/" + checkout.data.url.split("/").at(-1))).json();
      const pi = "pi_" + crypto.randomUUID();
      Object.assign(session, { payment_status: "paid", status: "complete", payment_intent: pi });
      await service.fetch("http://mock/__intent", { method: "POST", body: JSON.stringify({ id: pi, latest_charge: { amount_refunded: 0 } }) });
      await service.fetch("http://mock/__session", { method: "POST", body: JSON.stringify(session) });
      const payload = JSON.stringify({ id: "evt_1", type: "checkout.session.completed", livemode: false, data: { object: session } });
      const paid = await fetch(base + "/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": Stripe.webhooks.generateTestHeaderString({ payload, secret }) } });
      assert.equal(paid.status, 200);
      assert.equal((await call(`/api/tradeoff/report/${r.reportId}`, { cookie: safari.cookie })).data.access, "basic");
      assert.equal((await run()).length, 0, "a buyer does not also get the free-result email");
      assert.equal((await db.prepare("SELECT COUNT(*) n FROM report_emails WHERE report_id = ?").bind(r.reportId).first()).n, 1, "paid delivery is still queued");

      await db.prepare("UPDATE result_links SET expires_at = 1 WHERE report_id = ? AND kind = 'handoff'").bind(r.reportId).run();
      assert.equal((await call(handoff.data.path)).status, 410);
      assert.equal((await call(`/api/tradeoff/report/${r.reportId}`, { cookie: safari.cookie })).status, 401, "a shared address stops working");
    });

    await t.test("marketing consent is stored for beehiiv, and this mailer still sends only the result", async () => {
      const r = await save("consent@deeppersonaai.com", { marketingConsent: true });
      const mails = await run();
      assert.equal(mails.length, 1);
      assert.ok(!/unsubscribe/i.test(JSON.stringify(mails[0])));
      const stored = await db.prepare("SELECT s.marketing_consent c FROM quiz_sessions s JOIN quiz_reports q ON q.session_id = s.id WHERE q.id = ?").bind(r.reportId).first();
      assert.equal(stored.c, 1);
    });

    await t.test("mail failures retry, and abuse limits never block the result itself", async () => {
      const r = await save("retry@deeppersonaai.com");
      await service.fetch("http://mock/__fail");
      assert.equal((await run()).length, 0);
      const row = await db.prepare("SELECT status, error FROM result_links WHERE id = ?").bind(`result-${r.reportId}`).first();
      assert.deepEqual(row, { status: "retry", error: "resend_http_500" });
      await db.prepare("UPDATE result_links SET next_attempt = 0 WHERE id = ?").bind(`result-${r.reportId}`).run();
      assert.equal((await run()).length, 1);
      const queued = [];
      for (let i = 0; i < 6; i++) queued.push((await save("victim@deeppersonaai.com")).emailQueued);
      assert.deepEqual(queued, [true, true, true, true, true, false]);
    });
  } finally {
    await mf.dispose();
  }
});
