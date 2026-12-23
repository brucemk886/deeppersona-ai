import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { Miniflare } from "miniflare";
import Stripe from "stripe";

const loveCuts = ["spark", "loyalty", "depth", "freedom", "wealth", "public", "humor", "future", "calm"];
const loveCounters = { swap: "hold", crack: "bend", habit: "voice" };
const lifeCuts = ["calm", "reset", "roam", "mastery", "truth", "youth", "friends", "love", "health"];
const lifeCounters = { swap: "hold", years: "keep_years", drive: "autonomy" };

test("tradeoff quizzes: 10-card preview, live crowd stats threshold, submit, dynamic Stripe checkout, plan switch, webhook unlock, and zero bundle leakage", async (t) => {
  const webhookSecret = "whsec_tradeoff_local_fixture";
  const mockScript = `
    const prompts = [];
    const sessions = new Map(), keys = new Map(), intents = new Map();
    export default { async fetch(request) {
      const url = new URL(request.url);
      if(url.pathname==="/__ai")return Response.json(prompts);
      if(url.hostname==="api.kie.ai"){
        const body=await request.json();
        prompts.push({model:"kie",body});
        return Response.json({code:401});
      }
      if(["api.deepseek.com","generativelanguage.googleapis.com"].includes(url.hostname)){
        const body=await request.json();
        prompts.push(body);
        if(body.model==="deepseek-v4-pro")return new Response(null,{status:503});
        const text=" This is a synthetic reflection with enough text to exercise the validation rules.";
        const content=JSON.stringify({pattern:"First Priority"+text,tension:"Tension"+text,conversation:"Conversation"+text,practice:"Practice"+text});
        return Response.json({choices:[{finish_reason:"stop",message:{content}}]});
      }
      const id = url.pathname.split('/').at(-1);
      if (url.pathname === '/__session') { const s = await request.json(); sessions.set(s.id, s); return Response.json({ ok: true }); }
      if (url.pathname === '/__intent') { const i = await request.json(); intents.set(i.id, i); return Response.json({ ok: true }); }
      if (url.pathname.startsWith('/__session/')) return Response.json(sessions.get(id));
      if (request.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
        const form = new URLSearchParams(await request.text()), key = request.headers.get('idempotency-key');
        if (keys.has(key)) return Response.json(keys.get(key));
        const sid = 'cs_test_' + crypto.randomUUID();
        const s = {
          id: sid, object: 'checkout.session', mode: 'payment', status: 'open', livemode: false,
          amount_total: Number(form.get('line_items[0][price_data][unit_amount]')),
          currency: form.get('line_items[0][price_data][currency]'),
          client_reference_id: form.get('client_reference_id'),
          metadata: { order_id: form.get('metadata[order_id]') },
          payment_method_types: [...form.entries()].filter(([k]) => k.startsWith('payment_method_types')).map(([, v]) => v),
          payment_status: 'unpaid', payment_intent: null, url: 'https://checkout.stripe.com/c/pay/' + sid,
        };
        sessions.set(sid, s); keys.set(key, s); return Response.json(s);
      }
      if (request.method === 'POST' && url.pathname.endsWith('/expire')) {
        const sid = url.pathname.split('/').at(-2);
        const s = sessions.get(sid);
        if (s) s.status = 'expired';
        return Response.json(s || { status: 'expired' });
      }
      if (url.pathname.startsWith('/v1/checkout/sessions/')) return Response.json(sessions.get(id));
      if (url.pathname.startsWith('/v1/payment_intents/')) return Response.json(intents.get(id));
      return Response.json({ error: 'Unknown mock endpoint' }, { status: 404 });
    }};
  `;

  const mf = new Miniflare({
    host: "127.0.0.1",
    port: 0,
    inspectorPort: 0,
    workers: [
      {
        name: "app",
        modules: [
          "index.js",
          ...readdirSync("dist/server", { recursive: true }).filter((p) => p.endsWith(".js") && p !== "index.js"),
        ].map((p) => ({ type: "ESModule", path: resolve("dist/server", p) })),
        modulesRoot: resolve("dist/server"),
        compatibilityDate: "2026-05-22",
        compatibilityFlags: ["nodejs_compat"],
        bindings: {
          PAYMENT_PROVIDER: "stripe",
          DEEPSEEK_API_KEY:"mock-deepseek",GEMINI_API_KEY:"mock-gemini",KIE_API_KEY:"mock-kie",
          STRIPE_SECRET_KEY: "sk_test_local_fixture",
          STRIPE_WEBHOOK_SECRET: webhookSecret,
        },
        d1Databases: { DB: "tradeoff-test-db" },
        ratelimits: { CHECKOUT_RATE_LIMIT: { simple: { limit: 30, period: 60 } } },
        outboundService: "stripe-mock",
      },
      { name: "stripe-mock", modules: true, script: mockScript, compatibilityDate: "2026-05-22" },
    ],
  });

  try {
    const base = new URL(await mf.ready).origin;
    const mock = await mf.getWorker("stripe-mock");
    const db = await mf.getD1Database("DB");
    const getSession = async (id) => (await mock.fetch("http://mock/__session/" + id)).json();
    const setSession = (session) => mock.fetch("http://mock/__session", { method: "POST", body: JSON.stringify(session) });
    const setIntent = (intent) => mock.fetch("http://mock/__intent", { method: "POST", body: JSON.stringify(intent) });

    const call = async (path, { cookie, body, origin = base } = {}) => {
      const res = await fetch(base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(cookie ? { cookie } : {}),
          ...(body === undefined ? {} : { origin, "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch { data = { html: text }; }
      return { status: res.status, headers: res.headers, data };
    };

    const notify = async (type, object) => {
      const payload = JSON.stringify({ id: "evt_" + crypto.randomUUID(), type, livemode: false, data: { object } });
      const sig = Stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret });
      const res = await fetch(base + "/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": sig }, body: payload });
      return res.status;
    };

    await t.test("client bundles contain zero paid tradeoff copy", () => {
      const bundles = readdirSync("dist/client", { recursive: true }).filter((p) => p.endsWith(".js"));
      for (const file of bundles) {
        const text = readFileSync(resolve("dist/client", file), "utf8");
        assert.ok(!text.includes("Stopping a double-text spiral"), file);
        assert.ok(!text.includes("Audit one recurring commitment"), file);
      }
    });

    await t.test("both 10-card 4-slot photo arena pages render directly at /quiz/<slug>", async () => {
      const lovePage = await call("/quiz/love-elimination");
      assert.equal(lovePage.status, 200);
      assert.match(lovePage.data.html, /One has to go\./);
      assert.match(lovePage.data.html, /\/cards\/love-calm\.webp/);

      const lifePage = await call("/quiz/life-elimination");
      assert.equal(lifePage.status, 200);
      assert.match(lifePage.data.html, /One has to go\./);
      assert.match(lifePage.data.html, /\/cards\/life-freedom\.webp/);
    });

    await t.test("inline_soft preview returns free result without email, records stats, and leaks no paid body", async () => {
      const prev = await call("/api/tradeoff/preview", {
        body: { quizId: "life-elimination", cuts: lifeCuts, counterChoices: lifeCounters },
      });
      assert.equal(prev.status, 200, JSON.stringify(prev.data));
      assert.equal(prev.data.reading.survivor.id, "freedom");
      assert.equal(prev.data.reading.timeline.length, 10);
      assert.equal(prev.data.reading.highlights.length, 3);
      assert.ok(prev.data.reading.sections.filter((s) => s.locked).every((s) => s.body === undefined));
    });

    await t.test("crowd stats endpoint withholds percentages under 50 plays and publishes real percentages once >= 50", async () => {
      const low = await call("/api/tradeoff/stats?quiz=life-elimination");
      assert.equal(low.status, 200);
      assert.equal(low.data.totalPlays, 1);
      assert.deepEqual(low.data.keptLaterPct, {});

      await db.prepare("UPDATE tradeoff_card_stats SET plays = 60, kept_late = 48 WHERE quiz_id = 'life-elimination' AND card_id = 'health'").run();
      const ready = await call("/api/tradeoff/stats?quiz=life-elimination");
      assert.equal(ready.status, 200);
      assert.equal(ready.data.totalPlays, 60);
      assert.equal(ready.data.keptLaterPct.health, 80);
    });

    await t.test("submit, dual-tier plan switch, dynamic Stripe Checkout, webhook unlock, and refund work end-to-end", async () => {
      const saved = await call("/api/tradeoff/submit", {
        body: {
          sessionId: crypto.randomUUID(),
          quizId: "love-elimination",
          cuts: loveCuts,
          counterChoices: loveCounters,
          email: "qa-tradeoff@deeppersonaai.com",
          source: "tiktok",
          campaign: "factory-a",
        },
      });
      assert.equal(saved.status, 200, JSON.stringify(saved.data));
      const cookie = saved.headers.get("set-cookie").split(";")[0];
      const reportId = saved.data.reportId;

      const before = await call(`/api/tradeoff/report/${reportId}`, { cookie });
      assert.equal(before.status, 200);
      assert.equal(before.data.access, "free");
      const aiPath="/api/tradeoff/report/"+reportId;
      const generate=()=>call(aiPath,{cookie,body:{generate:true}});
      const requests=async()=> (await mock.fetch("https://mock/__ai")).json();
      assert.equal((await generate()).status,403);
      assert.equal(before.data.reflection,null);
      assert.equal((await call("/api/admin/love-ai")).status,401);
      assert.equal(before.data.reading.timeline.length, 10);
      assert.equal(before.data.reading.highlights.length, 3);
      assert.equal(before.data.reading.sections.find((s) => s.id === "scripts").locked, true);

      const basicCheckout = await call("/api/tradeoff/checkout", { cookie, body: { reportId, plan: "basic" } });
      assert.equal(basicCheckout.status, 200, JSON.stringify(basicCheckout.data));
      const basicSession = await getSession(basicCheckout.data.url.split("/").at(-1));
      assert.equal(basicSession.amount_total, 999);
      assert.deepEqual(basicSession.payment_method_types, []);

      const fullCheckout = await call("/api/tradeoff/checkout", { cookie, body: { reportId, plan: "full" } });
      assert.equal(fullCheckout.status, 200, JSON.stringify(fullCheckout.data));
      const fullSession = await getSession(fullCheckout.data.url.split("/").at(-1));
      assert.equal(fullSession.amount_total, 1499);
      assert.deepEqual(fullSession.payment_method_types, []);

      const pi = "pi_" + crypto.randomUUID();
      await setIntent({ id: pi, latest_charge: { amount_refunded: 0 } });
      Object.assign(fullSession, { payment_status: "paid", status: "complete", payment_intent: pi });
      await setSession(fullSession);
      assert.equal(await notify("checkout.session.completed", fullSession), 200);

      const after = await call(`/api/tradeoff/report/${reportId}`, { cookie });
      assert.equal(after.status, 200);
      assert.equal(after.data.access, "full");
      assert.equal(after.data.reflection.status,"available");
      assert.equal((await call(aiPath,{cookie,body:{generate:true},origin:"https://other.test"})).status,403);
      assert.equal((await requests()).length,0);
      const pair=await Promise.all([generate(),generate()]);
      assert.ok(pair.some(x=>x.data.reflection?.status==="done"),JSON.stringify(pair.map(x=>x.data.reflection)));
      const cached=await generate();
      assert.equal(cached.data.reflection.parts.length,4);
      assert.deepEqual((await call(aiPath,{cookie})).data.reflection,cached.data.reflection);
      const ai=await requests();
      assert.deepEqual(ai.map(r=>r.model),["deepseek-v4-pro","gemini-4-neon"]);
      assert.deepEqual(ai[0].messages,ai[1].messages);
      assert.ok(!JSON.stringify(ai).includes(reportId));
      assert.ok(!JSON.stringify(ai).includes("qa-tradeoff"));
      assert.equal(JSON.parse(ai[0].messages[1].content).followUps.length,3);
      assert.equal(after.data.reading.sections.find((s) => s.id === "scripts").locked, false);
      assert.equal(after.data.reading.sections.find((s) => s.id === "scripts").bullets.length, 12);

      // Reset the mock database only, to exercise a different preference.
      await db.prepare("DELETE FROM love_ai_reports WHERE report_id=?").bind(reportId).run();
      await db.prepare("INSERT OR REPLACE INTO love_ai_settings VALUES (1,'kie','')").run();
      const failed=await generate();
      assert.equal(failed.data.reflection.status,"failed");
      const attempts=(await requests()).slice(2);
      assert.deepEqual(attempts.map(a=>a.model),["kie","deepseek-v4-pro"]);
      assert.ok(!JSON.stringify(attempts).includes(reportId));
      assert.ok(!JSON.stringify(attempts).includes("qa-tradeoff"));
      await generate();
      assert.equal((await requests()).length,4);
      const reportHtml = await call(`/reports/${reportId}`, { cookie });
      assert.equal(reportHtml.status, 200);

      assert.equal(await notify("charge.refunded", { refunded: true, payment_intent: pi }), 200);
      const revoked = await call(`/api/tradeoff/report/${reportId}`, { cookie });
      assert.equal(revoked.data.access, "free");
      assert.equal(revoked.data.reflection,null);
      assert.equal((await generate()).status,403);
    });
  } finally {
    await mf.dispose();
  }
});
