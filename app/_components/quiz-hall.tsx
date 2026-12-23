"use client";
import { useState, useRef, useEffect } from "react";
import { type Card, categories, quizPath } from "@/lib/hall";
import { quizNumber, searchQuizzes } from "@/lib/test-search";
import { currentAttribution } from "@/lib/traffic";
import { QuizCover } from "./quiz-cover";
import s from "./quiz-hall.module.css";

const paths = [
  "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "M12 21 3 12C-2 5 7 0 12 6 17 0 26 5 21 12Z",
  "M20 15A9 9 0 0 1 9 3a9.3 9.3 0 1 0 11 12Z",
  "M10 22v-4H6v-5H3l3-5A7 7 0 1 1 18 14q-2 3 1 8",
  "M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  "M12 2v20M2 12h20M5 5l14 14M19 5 5 19",
];
function icon(d: string, size = 22) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}
function Slider({ cards, href }: { cards: Card[]; href: (c: Card) => string }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const start = useRef<number | null>(null);
  const swipe = useRef(0);
  const n = cards.length;
  const current = cards[index % n];
  useEffect(() => {
    if (
      n < 2 ||
      paused ||
      hover ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % n);
    }, 6500);
    return () => clearInterval(timer);
  }, [n, paused, hover]);
  function select(i: number) {
    setIndex((i + n) % n);
    setPaused(true);
  }
  if (!current) return null;
  return (
    <section aria-label="Featured quizzes">
      <a
        className={s.hero}
        href={href(current)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setPaused(true)}
        draggable={false}
        onPointerDown={(e) => {
          start.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
        onPointerUp={(e) => {
          if (start.current === null) return;
          const dx = e.clientX - start.current;
          start.current = null;
          if (n > 1 && Math.abs(dx) > 44) {
            swipe.current = Date.now() + 350;
            select(index + (dx < 0 ? 1 : -1));
          }
        }}
        onClick={(e) => {
          if (Date.now() < swipe.current) e.preventDefault();
        }}
      >
        <div className={s.backdrop}>
          <QuizCover cover={current.cover} image={current.image} />
        </div>
        <strong className={current.title.length > 25 ? s.long : ""}>
          {current.title}
        </strong>
        <span>Start quiz {icon("M4 12h16m-6-6 6 6-6 6", 17)}</span>
      </a>
      {n > 1 && (
        <div className={s.dots}>
          {cards.map((c, i) => (
            <button
              key={c.id}
              aria-label={"Show " + c.title}
              aria-current={i === index}
              onClick={() => select(i)}
            >
              <i />
            </button>
          ))}
          <button
            className={s.pause}
            aria-label={paused ? "Play slideshow" : "Pause slideshow"}
            onClick={() => setPaused(!paused)}
          >
            {icon(paused ? "M7 4L19 12 7 20Z" : "M8 5v14M16 5v14", 15)}
          </button>
        </div>
      )}
    </section>
  );
}
export function QuizHall({ cards }: { cards: Card[] }) {
  const [group, setGroup] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const safe = new URLSearchParams();
    const attr = currentAttribution();
    for (const k of [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "ttclid",
    ])
      if (params.has(k)) safe.set(k, params.get(k)!);
    if (attr.visitId) safe.set("lf_click", attr.visitId);
    if (safe.size) setQuery("?" + safe);
  }, []);
  const href = (a: Card) => quizPath(a.id) + query;
  const cats = [
    "",
    ...new Set(
      [...categories, ...cards.map((c) => c.category)].filter((k) =>
        cards.some((c) => c.category === k),
      ),
    ),
  ];
  // A search looks through every quiz, whatever category was open before.
  const searching = search.trim().length > 0;
  const { number, exact, items } = searchQuizzes(search, cards);
  const found = searching
    ? items
    : cards.filter((c) => !group || group === "All" || c.category === group);
  function section(title: string, items: Card[], more = false) {
    return items.length ? (
      <section className={s.shelf}>
        <div className={s.bar}>
          <h2>{title}</h2>
          {more && (
            <button onClick={() => setGroup("All")}>
              See all {icon("M9 5l7 7-7 7", 14)}
            </button>
          )}
        </div>
        <div className={s.grid}>
          {items.map((a) => (
            <a href={href(a)} key={a.id}>
              <div>
                <QuizCover cover={a.cover} image={a.image} />
                {a.number && <b>{quizNumber(a.number)}</b>}
              </div>
              <strong>{a.title}</strong>
              <small>{a.category}</small>
            </a>
          ))}
        </div>
      </section>
    ) : null;
  }
  return (
    <main className={s.page}>
      <div className={s.inner}>
        <header>
          <h1>DeepPersona</h1>
          <details>
            <summary aria-label="Menu">{icon("M3 7H21M3 17H21")}</summary>
            <div>
              <a href="/recover">My reports</a>
              <a href="/contact">Contact</a>
              <a href="/privacy">Privacy</a>
            </div>
          </details>
        </header>
        <form
          role="search"
          className={s.search}
          onSubmit={(e) => {
            e.preventDefault();
            const only = exact ?? (items.length === 1 ? items[0] : undefined);
            if (searching && only) location.assign(href(only));
          }}
        >
          {icon("M21 21l-5-5 M18 10a8 8 0 1 1-16 0a8 8 0 1 1 16 0", 20)}
          <input
            type="search"
            enterKeyHint="go"
            autoComplete="off"
            aria-label="Search by quiz number or name"
            placeholder="Quiz number, like 04"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button>Go</button>
        </form>
        {!searching && (
          <Slider cards={cards.filter((c) => c.banner)} href={href} />
        )}
        {!searching && <nav aria-label="Quiz categories">
          {cats.map((v) => {
            const i = v
              ? categories.indexOf(v) < 0
                ? 5
                : categories.indexOf(v) + 1
              : 0;
            return (
              <button
                key={v}
                aria-pressed={v === (group === "All" ? "" : group)}
                onClick={() => setGroup(v)}
              >
                <span
                  style={{
                    background: [
                      "#ffe7cc",
                      "#ffd7d5",
                      "#ebdcff",
                      "#d6edff",
                      "#def3d9",
                      "#eeeafa",
                    ][i],
                  }}
                >
                  {icon(paths[i], 25)}
                </span>
                {v || "All"}
              </button>
            );
          })}
        </nav>}
        {searching && exact ? (
          <section aria-label="Your quiz" className={s.match}>
            <a className={s.hero} href={href(exact)}>
              <div className={s.backdrop}>
                <QuizCover cover={exact.cover} image={exact.image} />
              </div>
              <em>Quiz {quizNumber(exact.number!)}</em>
              <strong className={exact.title.length > 25 ? s.long : ""}>
                {exact.title}
              </strong>
              <span>Start quiz {icon("M4 12h16m-6-6 6 6-6 6", 17)}</span>
            </a>
          </section>
        ) : searching && !found.length ? (
          <>
            <p role="status">
              {number
                ? `There is no quiz ${quizNumber(number)} yet. Here are all the quizzes.`
                : "No quizzes match your search. Here are all the quizzes."}
            </p>
            {section("All quizzes", cards)}
          </>
        ) : !found.length ? (
          <p>No quizzes are available right now.</p>
        ) : searching || group ? (
          section(searching ? "Search results" : group + " quizzes", found)
        ) : (
          <>
            {section(
              "Popular quizzes",
              cards.filter((c) => c.featured),
              true,
            )}
            {section(
              cards.some((c) => c.featured) ? "More quizzes" : "All quizzes",
              cards.filter((c) => !c.featured),
            )}
          </>
        )}
        <footer>
          <p>For entertainment and self-reflection. Ages 18+.</p>
          <a href="/recover">Find my reports</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/refunds">Refunds</a>
          <a href="/contact">Contact</a>
        </footer>
      </div>
    </main>
  );
}
