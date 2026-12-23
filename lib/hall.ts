import type { QuizTest } from "./quiz";
import { isTradeoffQuizId } from "./tradeoff-quizzes";

export type Card = {
  id: string;
  title: string;
  category: string;
  cover: number;
  image?: string;
  position: number;
  active: boolean;
  featured: boolean;
  banner: boolean;
  /** Public quiz number. Videos refer to it, so it never follows the sort order. */
  number?: number;
};
export type HallQuestion = {
  prompt: string;
  answers: string[];
  readings?: string[];
};
export type CardEdit = Card &
  Partial<HallQuestion> & { more?: HallQuestion[]; upload?: string };
export function validQuestion(q: Partial<HallQuestion>) {
  const text = (s: unknown, n: number) =>
    typeof s === "string" && s.trim().length > 0 && s.length <= n;
  return (
    q &&
    text(q.prompt, 600) &&
    Array.isArray(q.answers) &&
    q.answers.length === 4 &&
    q.answers.every((v) => text(v, 240) && !v.includes("|")) &&
    new Set(q.answers.map((v) => v.trim())).size === 4 &&
    (q.readings === undefined ||
      (Array.isArray(q.readings) &&
        q.readings.length === 4 &&
        q.readings.every((v) => text(v, 3000))))
  );
}
export const astroId = "astro-reading";
export const categories = ["Love", "Zodiac", "Personality", "Visual"];
export const available = (t: QuizTest) =>
  t.active && (t.id === astroId || isTradeoffQuizId(t.id) || !!t.questionCount);
// Numbers of the quizzes that were live before numbering. A number saved in the admin wins.
const launchNumbers: Record<string, number> = {
  "attachment-style": 1,
  "love-elimination": 2,
  "life-elimination": 3,
  [astroId]: 4,
};
export const quizPath = (id: string) => "/quiz/" + encodeURIComponent(id);

export function toCard(test: QuizTest): Card {
  const { id, title, active, featured, position, home } = test;
  return {
    id,
    title,
    active,
    featured,
    position,
    category:
      home?.category ??
      (test.presentationMode === "text" ? "Personality" : "Visual"),
    image: home?.image,
    cover: home?.cover ?? (id === "attachment-style" ? 17 : 0),
    banner: home?.banner ?? false,
    number: home?.number ?? launchNumbers[id],
  };
}

export function validCard(row: CardEdit) {
  const text = (s: unknown, limit: number) =>
    typeof s === "string" &&
    s.trim() === s &&
    s.length > 0 &&
    s.length <= limit &&
    !/[\r\n\t]/.test(s);
  return (
    row &&
    text(row.id, 100) &&
    /^[a-z0-9][a-z0-9_-]*$/.test(row.id) &&
    text(row.title, 140) &&
    text(row.category, 32) &&
    row.category.toLowerCase() !== "all" &&
    Number.isSafeInteger(row.cover) &&
    row.cover >= 0 &&
    row.cover <= 20 &&
    Number.isSafeInteger(row.position) &&
    row.position >= 0 &&
    row.position <= 9999999 &&
    (row.number === undefined ||
      (Number.isSafeInteger(row.number) &&
        row.number > 0 &&
        row.number <= 999)) &&
    [row.active, row.featured, row.banner].every(
      (v) => typeof v === "boolean",
    ) &&
    (row.image === undefined ||
      row.image === "" ||
      (typeof row.image === "string" && /^[0-9a-f-]{36}$/.test(row.image))) &&
    (row.upload === undefined ||
      (typeof row.upload === "string" && row.upload.length < 320000)) &&
    ((row.prompt === undefined &&
      row.answers === undefined &&
      row.more === undefined &&
      row.readings === undefined) ||
      (validQuestion(row) &&
        (row.more === undefined ||
          (Array.isArray(row.more) &&
            row.more.length < 40 &&
            row.more.every(validQuestion)))))
  );
}
