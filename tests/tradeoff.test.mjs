import assert from "node:assert/strict";
import test from "node:test";
import { buildSync } from "esbuild";

const bundle = buildSync({
  stdin: {
    contents: `
      export * from "./lib/tradeoff-types.ts";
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
  replayArena,
  interpolateCounterText,
  LIFE_ELIMINATION_ID,
  LOVE_ELIMINATION_ID,
  publicTradeoffQuiz,
  buildTradeoffSnapshot,
  parseTradeoffSubmission,
  projectTradeoffReading,
  tradeoffPlanForAmount,
} = await import("data:text/javascript;base64," + Buffer.from(bundle).toString("base64"));

// 10 love cards: [calm, priority, spark, loyalty] start; 6 challengers [depth, freedom, wealth, public, humor, future] enter 1 by 1.
const loveCuts = ["spark", "loyalty", "depth", "freedom", "wealth", "public", "humor", "future", "calm"]; // survivor = priority
const loveCounters = { swap: "hold", crack: "bend", habit: "voice" };

// 10 life cards: [freedom, health, love, calm] start; 6 challengers [reset, roam, mastery, truth, youth, friends] enter 1 by 1.
const lifeCuts = ["calm", "reset", "roam", "mastery", "truth", "youth", "friends", "love", "health"]; // survivor = freedom
const lifeCounters = { swap: "trade", years: "sell_years", drive: "autonomy" };

test("10-card 4-slot challenger elimination replays slots cleanly: 4 -> +6 challengers -> 3 -> 2 (1v1) -> 1 + 3 counter-attacks", () => {
  const quiz = publicTradeoffQuiz(LOVE_ELIMINATION_ID);
  assert.ok(quiz);
  assert.equal(quiz.cards.length, 10);
  assert.equal(quiz.counterAttacks.length, 3);

  // Initial table has 4 cards, 6 challengers waiting
  const step0 = replayArena(quiz.cards, []);
  assert.equal(step0.ok, true);
  assert.deepEqual(step0.state.slots.map((c) => c.id), ["calm", "priority", "spark", "loyalty"]);
  assert.equal(step0.state.queue.length, 6);
  assert.equal(step0.state.isFinalDuel, false);

  // Cut 1 ("spark" at index 2) -> challenger "depth" replaces slot 2 directly
  const step1 = replayArena(quiz.cards, ["spark"]);
  assert.equal(step1.ok, true);
  assert.deepEqual(step1.state.slots.map((c) => c.id), ["calm", "priority", "depth", "loyalty"]);
  assert.equal(step1.state.justEnteredId, "depth");
  assert.equal(step1.state.queue.length, 5);

  // Cut 2 ("loyalty" at index 3) -> challenger "freedom" replaces slot 3, betrayal detected
  const step2 = replayArena(quiz.cards, ["spark", "loyalty"]);
  assert.equal(step2.ok, true);
  assert.deepEqual(step2.state.slots.map((c) => c.id), ["calm", "priority", "depth", "freedom"]);
  assert.equal(step2.betrayedOriginalForChallenger, true);

  // Cut 6 -> last challenger "future" has entered; deck exhausted, still 4 cards on table
  const step6 = replayArena(quiz.cards, loveCuts.slice(0, 6));
  assert.equal(step6.ok, true);
  assert.equal(step6.state.slots.length, 4);
  assert.equal(step6.state.queue.length, 0);

  // Cut 7 -> shrinks to 3 cards; Cut 8 -> Final 1v1 duel (2 cards remaining)
  const step7 = replayArena(quiz.cards, loveCuts.slice(0, 7));
  assert.equal(step7.ok, true);
  assert.equal(step7.state.slots.length, 3);

  const step8 = replayArena(quiz.cards, loveCuts.slice(0, 8));
  assert.equal(step8.ok, true);
  assert.equal(step8.state.slots.length, 2);
  assert.equal(step8.state.isFinalDuel, true);

  // Reject cutting a card not currently on table (e.g., "depth" at step 0 before it enters)
  const invalidEarly = parseTradeoffSubmission(
    LOVE_ELIMINATION_ID,
    ["depth", "spark", "loyalty", "freedom", "wealth", "public", "humor", "future", "calm"],
    loveCounters,
  );
  assert.equal(invalidEarly.ok, false);

  // Reject missing or invalid counter-attacks
  assert.equal(parseTradeoffSubmission(LOVE_ELIMINATION_ID, loveCuts, undefined).ok, false);
  assert.equal(parseTradeoffSubmission(LOVE_ELIMINATION_ID, loveCuts, { swap: "hold" }).ok, false);
  assert.equal(parseTradeoffSubmission(LOVE_ELIMINATION_ID, loveCuts, { swap: "bogus", crack: "bend", habit: "voice" }).ok, false);

  // Counter-attack dynamic template interpolation works
  const interpolated = interpolateCounterText("Trade {{survivor}} for {{final_cut}} & {{first_cut}}?", {
    survivor: "First Priority",
    final_cut: "Emotional Peace",
    first_cut: "Real Chemistry",
  });
  assert.equal(interpolated, "Trade First Priority for Emotional Peace & Real Chemistry?");

  // Full 9 cuts + 3 counter-attacks produce survivor "priority" and zero paid copy leakage in free reading
  const parsed = parseTradeoffSubmission(LOVE_ELIMINATION_ID, loveCuts, loveCounters);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const snapshot = buildTradeoffSnapshot(parsed.quiz, parsed.value);
  assert.equal(snapshot.survivor.id, "priority");
  assert.equal(snapshot.timeline.length, 10);
  assert.equal(snapshot.timeline[0].cardId, "spark");
  assert.equal(snapshot.timeline.at(-1).status, "kept");
  assert.equal(snapshot.highlights.length, 3);
  assert.deepEqual(snapshot.submission.counterChoices, loveCounters);

  const free = projectTradeoffReading(snapshot, "free");
  assert.equal(free.sections.filter((s) => !s.locked).length, 2);
  assert.equal(free.sections.filter((s) => s.locked).length, 4);
  for (const locked of free.sections.filter((s) => s.locked)) {
    assert.equal(locked.body, undefined);
    assert.equal(locked.bullets, undefined);
  }
  assert.ok(!JSON.stringify(free).includes("Stopping a double-text spiral"));

  const full = projectTradeoffReading(snapshot, "full");
  assert.ok(full.sections.every((s) => !s.locked));
  assert.equal(full.sections.find((s) => s.id === "scripts").bullets.length, 12);
});

test("life edition validates 9 cuts + 3 counter-attacks, preserves inline_soft gate, and protects paid chapters", () => {
  const quiz = publicTradeoffQuiz(LIFE_ELIMINATION_ID);
  assert.ok(quiz);
  assert.equal(quiz.cards.length, 10);
  assert.equal(quiz.counterAttacks.length, 3);
  assert.equal(quiz.emailGate, "inline_soft");

  const parsed = parseTradeoffSubmission(LIFE_ELIMINATION_ID, lifeCuts, lifeCounters);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const snapshot = buildTradeoffSnapshot(parsed.quiz, parsed.value);
  assert.equal(snapshot.survivor.id, "freedom");
  assert.equal(snapshot.archetype.key, "sovereign_architect");
  assert.equal(snapshot.timeline.length, 10);
  assert.equal(snapshot.highlights.length, 3);
  assert.equal(snapshot.highlights[2].value, "Paid 5 Yrs");
  assert.match(snapshot.shareQuote, /paid 5 years/);

  const free = projectTradeoffReading(snapshot, "free");
  assert.ok(!JSON.stringify(free).includes("Audit one recurring commitment"));
  assert.equal(tradeoffPlanForAmount(LOVE_ELIMINATION_ID, 999), "basic");
  assert.equal(tradeoffPlanForAmount(LOVE_ELIMINATION_ID, 1499), "full");
  assert.equal(tradeoffPlanForAmount(LIFE_ELIMINATION_ID, 499), "basic");
  assert.equal(tradeoffPlanForAmount(LIFE_ELIMINATION_ID, 999), "full");
});
