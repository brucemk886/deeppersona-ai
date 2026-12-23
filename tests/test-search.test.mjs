import assert from "node:assert/strict";
import test from "node:test";
import { parseQuizNumber, quizNumber, searchQuizzes } from "../lib/test-search.ts";

const cards = [
  { id: "love", title: "10-Card Love Cut", category: "Love", number: 2 },
  { id: "astro", title: "Are they into you?", category: "Zodiac", number: 4 },
  { id: "draft", title: "Quiet strengths", category: "Personality" },
];

test("every way of writing a quiz number finds the same quiz", () => {
  for (const q of ["04", "4", " #04 ", "No. 4", "quiz 4", "０４", "004"])
    assert.equal(searchQuizzes(q, cards).exact?.id, "astro", q);
  assert.equal(quizNumber(4), "04");
  assert.equal(quizNumber(112), "112");
  for (const q of ["", "0", "00", "4a", "1234", "love"])
    assert.equal(parseQuizNumber(q), null, q);
});

test("the number belongs to the quiz, not to its place in the list", () => {
  assert.equal(searchQuizzes("04", [...cards].reverse()).exact?.id, "astro");
});

test("words search titles, and an unused number falls back to titles", () => {
  assert.deepEqual(searchQuizzes("quiet", cards).items.map((c) => c.id), ["draft"]);
  assert.deepEqual(searchQuizzes("10", cards).items.map((c) => c.id), ["love"]);
  const none = searchQuizzes("07", cards);
  assert.equal(none.number, 7);
  assert.equal(none.exact, undefined);
  assert.equal(none.items.length, 0);
});
