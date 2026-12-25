import assert from "node:assert/strict";
import test from "node:test";
import { buildSync } from "esbuild";

const bundle = buildSync({
  stdin: {
    contents: `
      export * from "./lib/scene-types.ts";
      export * from "./lib/scene-quizzes.ts";
      export * from "./lib/scene-reports.ts";
      export * from "./lib/tradeoff-quizzes.ts";
      export * from "./lib/tradeoff-reports.ts";
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
}).outputFiles[0].text;

const {
  AVOIDANT_SCENES_ID,
  ATTACHMENT_TRIGGER_ID,
  publicSceneQuiz,
  scoreSceneAnswers,
  parseSceneSubmission,
  buildSceneSnapshot,
  projectSceneReading,
  scenePlanForAmount,
  publicTradeoffQuiz,
  parseTradeoffSubmission,
  buildTradeoffSnapshot,
  projectTradeoffReading,
} = await import("data:text/javascript;base64," + Buffer.from(bundle).toString("base64"));

test("Option A: attachment-trigger 10-card elimination classifies Avoidant pattern and protects paid chapters", () => {
  const quiz = publicTradeoffQuiz(ATTACHMENT_TRIGGER_ID);
  assert.ok(quiz);
  assert.equal(quiz.cards.length, 10);
  // Start [read, cling, hotcold, talk], challengers [silent, effort, overload, mixed, space, vulnerable]
  // Cut 9 so "cling" survives (avoidant)
  const cuts = ["read", "hotcold", "talk", "silent", "effort", "mixed", "vulnerable", "overload", "space"];
  const counters = { swap: "shield", reflex: "shut_down", loop: "pull_close" };
  const parsed = parseTradeoffSubmission(ATTACHMENT_TRIGGER_ID, cuts, counters);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const snap = buildTradeoffSnapshot(parsed.quiz, parsed.value);
  assert.equal(snap.survivor.id, "cling");
  assert.equal(snap.archetype.key, "dismissive_avoidant");

  const free = projectTradeoffReading(snap, "free");
  assert.ok(free.sections.filter((s) => s.locked).every((s) => s.body === undefined && s.bullets === undefined));
  assert.ok(!JSON.stringify(free).includes("Taking space without vanishing"));

  const full = projectTradeoffReading(snap, "full");
  assert.equal(full.sections.find((s) => s.id === "scripts").bullets.length, 12);
});

test("Option B: avoidant-scenes 6-scene reaction quiz scores spectrum, enforces top-2 1v1 duel, and protects paid copy", () => {
  const quiz = publicSceneQuiz(AVOIDANT_SCENES_ID);
  assert.ok(quiz);
  assert.equal(quiz.scenes.length, 6);

  const avoidantAnswers = {
    s1: "s1_avoid",
    s2: "s2_avoid",
    s3: "s3_avoid",
    s4: "s4_fear",
    s5: "s5_avoid",
    s6: "s6_fear",
  };
  const scored = scoreSceneAnswers(quiz, avoidantAnswers);
  assert.deepEqual(scored.topTwo, ["avoidant", "fearful"]);

  // Reject duel winner outside topTwo
  assert.equal(parseSceneSubmission(AVOIDANT_SCENES_ID, avoidantAnswers, "secure").ok, false);

  const parsed = parseSceneSubmission(AVOIDANT_SCENES_ID, avoidantAnswers, "avoidant");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const snap = buildSceneSnapshot(parsed.quiz, parsed.value);
  assert.equal(snap.primaryStyle, "avoidant");
  assert.equal(snap.secondaryStyle, "fearful");
  assert.equal(snap.choices.length, 6);
  assert.equal(snap.spectrum[0].key, "avoidant");

  const free = projectSceneReading(snap, "free");
  assert.equal(free.sections.filter((s) => !s.locked).length, 2);
  assert.equal(free.sections.filter((s) => s.locked).length, 4);
  assert.ok(!JSON.stringify(free).includes("Asking for space safely"));

  const full = projectSceneReading(snap, "full");
  assert.equal(full.sections.find((s) => s.id === "scripts").bullets.length, 12);
  assert.equal(scenePlanForAmount(AVOIDANT_SCENES_ID, 999), "basic");
  assert.equal(scenePlanForAmount(AVOIDANT_SCENES_ID, 1499), "full");
});
