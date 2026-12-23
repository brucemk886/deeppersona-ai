import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Miniflare } from "miniflare";

test("homepage management, independent quiz, frozen reports and paid access", async (t) => {
  const modules = [
    "index.js",
    ...readdirSync("dist/server", { recursive: true }).filter(
      (p) => p.endsWith(".js") && p !== "index.js",
    ),
  ].map((p) => ({ type: "ESModule", path: resolve("dist/server", p) }));
  const mf = new Miniflare({
    host: "127.0.0.1",
    port: 0,
    inspectorPort: 0,
    workers: ["editor", "restart"].map((name) => ({
      name,
      modules,
      modulesRoot: resolve("dist/server"),
      compatibilityDate: "2026-05-22",
      compatibilityFlags: ["nodejs_compat"],
      bindings: {
        ADMIN_PASSWORD: "fixture",
        ADMIN_SESSION_SECRET: "catalog-local-fixture",
        STRIPE_SECRET_KEY: "sk_test_local_fixture",
      },
      d1Databases: { DB: "catalog-db" },
    })),
  });
  try {
    const base = new URL(await mf.ready).origin;
    const db = await mf.getD1Database("DB", "editor");
    const issuedAt = String(Math.floor(Date.now() / 1000));
    const cookie =
      "deeppersona_admin=" +
      issuedAt +
      "." +
      createHmac("sha256", "catalog-local-fixture")
        .update("admin-otp." + issuedAt)
        .digest("hex");
    const request = async (
      path,
      {
        method = "GET",
        body,
        admin = false,
        locale = "en",
        worker = "editor",
        origin = base,
        profileCookie,
      } = {},
    ) => {
      const stub = await mf.getWorker(worker);
      const response = await stub.fetch(base + path, {
        method,
        headers: {
          origin,
          "content-type": "application/json",
          "accept-language": locale,
          ...(admin
            ? { cookie }
            : profileCookie
              ? { cookie: profileCookie }
              : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = { error: text };
      }
      return { status: response.status, headers: response.headers, data };
    };
    const api = "/api/admin/hall";
    const get = async () => (await request(api, { admin: true })).data.cards;
    const put = (rows, before = [], extra = {}) =>
      request(api, {
        admin: true,
        method: "PUT",
        body: { rows, before },
        ...extra,
      });
    const card = {
      id: "signals",
      title: "Mixed signals?",
      category: "Love",
      position: 10,
      cover: 18,
      featured: true,
      banner: true,
      active: true,
      prompt: "Who calls first?",
      answers: ["Me", "Them", "Both", "Neither"],
    };
    assert.equal((await request(api)).status, 401);
    assert.equal((await put([card], [], { admin: false })).status, 401);
    assert.equal(
      (await put([card], [], { origin: "https://invalid.example" })).status,
      403,
    );
    assert.equal((await put([card, card])).status, 400);
    assert.equal(
      (await put([card, { ...card, id: "bad", answers: ["one"] }])).status,
      400,
    );
    assert.ok(!(await get()).some((t) => t.id === card.id));
    assert.equal((await put([card])).status, 200);
    const original = (await get()).find((t) => t.id === card.id);
    assert.equal(original.count, 1);
    // Quizzes live before numbering keep 01-04; a new one gets the next free number.
    const numbers = async () =>
      Object.fromEntries((await get()).map((t) => [t.id, t.number]));
    const first = await numbers();
    assert.deepEqual(
      ["attachment-style", "love-elimination", "life-elimination", "astro-reading", card.id].map((id) => first[id]),
      [1, 2, 3, 4, 5],
    );
    const clash = await put([{ ...original, number: 4 }], [original]);
    assert.equal(clash.status, 400);
    assert.match(clash.data.error, /编号 04 重复/);
    assert.equal((await put([{ ...original, number: 0 }], [original])).status, 400);
    assert.equal((await put([{ ...original, number: 12 }], [original])).status, 200);
    const numbered = (await get()).find((t) => t.id === card.id);
    assert.equal(numbered.number, 12);
    // Saving without a number, as an older sheet does, and sorting leave it alone.
    assert.equal((await put([{ ...numbered, number: undefined, position: 1 }], [numbered])).status, 200);
    assert.equal((await numbers())[card.id], 12);
    Object.assign(original, (await get()).find((t) => t.id === card.id));
    const updated = {
      ...original,
      title: "Which signals?",
      category: "Visual",
      position: 5,
    };
    assert.equal((await put([updated], [original])).status, 200);
    assert.equal((await put([original], [original])).status, 409);
    const home = await request("/", { worker: "restart" });
    assert.match(home.data.error, /Which signals/);
    assert.match(home.data.error, /\/quiz\/signals/);
    assert.match((await request("/quiz/signals")).data.error, /Which signals/);
    assert.match(
      (await request("/quiz/astro-reading")).data.error,
      /Start the quiz/,
    );
    const [q] = (
      await request("/api/questions?test=signals&all=1", { admin: true })
    ).data.questions;
    const test = (await request("/api/tests")).data.tests.find(
      (t) => t.id === "signals",
    );
    const setPrice = () =>
      request("/api/tests", {
        method: "PUT",
        admin: true,
        body: { ...test, reportPriceCents: 499 },
      });
    assert.equal((await setPrice()).status, 400);
    const edit = async (text) =>
      request("/api/questions", {
        method: "PUT",
        admin: true,
        body: {
          ...q,
          options: q.options.map((o) => ({
            ...o,
            interpretation: text + o.label,
          })),
        },
      });
    assert.equal((await edit("INTERPRET_")).status, 200);
    assert.ok(
      !JSON.stringify(
        (await request("/api/questions?test=signals")).data,
      ).includes("INTERPRET_"),
    );
    const submit = async () => {
      const saved = await request("/api/submit", {
        method: "POST",
        body: {
          email: "qa-hall@deeppersonaai.com",
          testId: card.id,
          sessionId: crypto.randomUUID(),
          answerChoices: { [q.id]: 1 },
        },
      });
      assert.equal(saved.status, 200);
      const profileCookie = saved.headers.get("set-cookie").split(";")[0];
      const id = saved.data.reportId;
      return {
        id,
        read: async () =>
          (await request("/api/reports/" + id, { profileCookie })).data,
        deep: () =>
          request("/api/checkout", {
            profileCookie,
            method: "POST",
            body: { reportId: id, tier: "deep" },
          }),
      };
    };
    const free = await submit();
    assert.equal(
      (await free.read()).deepResult.modules[0].reflection,
      "INTERPRET_Them",
    );
    assert.equal((await free.read()).deepAmountCents, 0);
    assert.equal((await free.deep()).status, 409);
    assert.equal((await setPrice()).status, 200);
    const paid = await submit();
    const locked = await paid.read();
    assert.equal(locked.amountCents, 499);
    assert.equal(locked.unlocked, false);
    assert.ok(!JSON.stringify(locked).includes("INTERPRET_"));
    assert.equal((await edit("REVISED_")).status, 200);
    await db
      .prepare(
        "INSERT INTO payment_orders (id,report_id,amount_cents,livemode,status) VALUES (?,?,499,0,'paid')",
      )
      .bind(crypto.randomUUID(), paid.id)
      .run();
    const old = (await get()).find((t) => t.id === card.id);
    assert.equal((await put([{ ...old, active: false }], [old])).status, 200);
    assert.ok(
      !(await request("/", { worker: "restart" })).data.error.includes(
        "/quiz/signals",
      ),
    );
    assert.equal((await request("/quiz/signals")).status, 404);
    assert.equal(
      (await paid.read()).deepResult.modules[0].reflection,
      "INTERPRET_Them",
    );
    const upload = readFileSync("public/quiz/symbols-768.webp").toString(
      "base64",
    );
    const multi = {
      ...card,
      id: "two",
      upload,
      more: [
        {
          prompt: "And tomorrow?",
          answers: card.answers,
          readings: card.answers.map((v) => "SECRET_" + v),
        },
      ],
    };
    assert.equal((await put([multi])).status, 200);
    const two = (await get()).find((t) => t.id === "two");
    assert.equal(two.count, 2);
    const path = "/api/cover/" + two.image;
    const response = await (await mf.getWorker("editor")).fetch(base + path);
    assert.equal(
      Buffer.from(await response.arrayBuffer()).toString("base64"),
      upload,
    );
    const questions = (await request("/api/questions?test=two")).data.questions;
    assert.equal(questions.length, 2);
    assert.equal(questions[1].prompt, "And tomorrow?");
    assert.ok(!JSON.stringify(questions).includes("SECRET_"));
    assert.ok(
      JSON.stringify(
        (await request("/api/questions?test=two&all=1", { admin: true })).data,
      ).includes("SECRET_Me"),
    );
    assert.equal((await put([{ ...two, active: false }], [two])).status, 200);
    assert.equal((await request(path)).status, 404);
    assert.equal((await request(path, { admin: true })).status, 200);
    const hidden = (await get()).find((t) => t.id === "two");
    assert.equal((await put([{ ...hidden, image: "" }], [hidden])).status, 200);
    assert.equal((await request(path, { admin: true })).status, 404);
  } finally {
    await mf.dispose();
  }
});
