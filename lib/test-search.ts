type Searchable = { title: string; category: string; number?: number };

export const quizNumber = (n: number) => String(n).padStart(2, "0");

/** "04", "4", "#04", "No. 4" and "quiz 4" all mean quiz 4. */
export function parseQuizNumber(query: string): number | null {
  const digits = query
    .normalize("NFKC")
    .trim()
    .match(/^(?:(?:quiz|test|number|no\.?)\s*)?#?\s*(\d{1,3})$/i)?.[1];
  return digits && +digits > 0 ? +digits : null;
}

/** A number finds the quiz carrying it. Anything else, or a number nobody carries, searches titles. */
export function searchQuizzes<T extends Searchable>(query: string, cards: T[]) {
  const number = parseQuizNumber(query);
  const exact =
    number === null ? undefined : cards.find((c) => c.number === number);
  const words = query.normalize("NFKC").trim().toLowerCase();
  return {
    number,
    exact,
    items: exact
      ? [exact]
      : words
        ? cards.filter((c) =>
            [c.title, c.category].join(" ").toLowerCase().includes(words),
          )
        : cards,
  };
}
