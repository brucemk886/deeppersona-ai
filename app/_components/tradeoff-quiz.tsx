"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  interpolateCounterText,
  replayArena,
  type PublicTradeoffQuiz,
  type PublicTradeoffReading,
  type TradeoffCard,
  type TradeoffCrowdStats,
} from "@/lib/tradeoff-types";
import { currentAttribution, type Attribution } from "@/lib/traffic";
import { TradeoffReport } from "./tradeoff-report";
import { playTradeoffSfx } from "./tradeoff-sfx";
import s from "./tradeoff.module.css";

type Phase = "arena" | "counter" | "calculating" | "email" | "result";

export function TradeoffQuiz({ quiz }: { quiz: PublicTradeoffQuiz }) {
  const [cuts, setCuts] = useState<string[]>([]);
  const [counterIdx, setCounterIdx] = useState(0);
  const [counterChoices, setCounterChoices] = useState<Record<string, string>>({});
  const [lockedCounterOpt, setLockedCounterOpt] = useState<string | null>(null);
  const [slashingId, setSlashingId] = useState<string | null>(null);
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [whisper, setWhisper] = useState<{ tag: string; text: string; gold?: boolean } | null>(null);
  const [whisperKey, setWhisperKey] = useState(0);
  const [crowdStats, setCrowdStats] = useState<TradeoffCrowdStats>({ totalPlays: 0, keptLaterPct: {} });
  const [muted, setMuted] = useState(false);
  const [phase, setPhase] = useState<Phase>("arena");
  const [calcPct, setCalcPct] = useState(32);
  const [email, setEmail] = useState("");
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [emailedTo, setEmailedTo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedReportId, setSavedReportId] = useState<string | null>(null);
  const [reading, setReading] = useState<PublicTradeoffReading | undefined>(undefined);
  const session = useRef<{ id: string; attribution: Attribution } | null>(null);

  // Preload all 10 editorial photos immediately so every challenger flip is instant
  useEffect(() => {
    for (const card of quiz.cards) {
      const img = new Image();
      img.src = card.image;
    }
    void fetch(`/api/tradeoff/stats?quiz=${encodeURIComponent(quiz.id)}`)
      .then((res) => (res.ok ? (res.json() as Promise<TradeoffCrowdStats>) : null))
      .then((data) => {
        if (data) setCrowdStats(data);
      })
      .catch(() => undefined);
  }, [quiz.cards, quiz.id]);

  const track = useCallback(
    (eventName: string, extra?: { questionId?: string; optionLabel?: string; step?: number }) => {
      const current = session.current;
      if (!current) return;
      void fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: current.id,
          testId: quiz.id,
          eventName,
          source: current.attribution.source,
          campaign: current.attribution.campaign,
          medium: current.attribution.medium,
          content: current.attribution.content,
          visitId: current.attribution.visitId,
          ...extra,
        }),
      }).catch(() => undefined);
    },
    [quiz.id],
  );

  useEffect(() => {
    session.current = { id: crypto.randomUUID(), attribution: currentAttribution() };
    track("session_started");
    track("quiz_started");
  }, [track]);

  const replay = useMemo(() => replayArena(quiz.cards, cuts), [quiz.cards, cuts]);
  const { slots, queue, stepIndex, totalSteps, isFinalDuel, justEnteredId } = replay.state;
  const totalJourneySteps = totalSteps + quiz.counterAttacks.length;
  const currentJourneyStep = phase === "arena" ? stepIndex : totalSteps + counterIdx;

  const survivorCard = replay.survivor;
  const firstCutCard = cuts.length ? quiz.cards.find((c) => c.id === cuts[0]) ?? null : null;
  const finalCutCard = cuts.length ? quiz.cards.find((c) => c.id === cuts[cuts.length - 1]) ?? null : null;

  const counterVars = useMemo(
    () => ({
      survivor: survivorCard?.label ?? "your survivor",
      final_cut: finalCutCard?.label ?? "your final cut",
      first_cut: firstCutCard?.label ?? "your 1st cut",
    }),
    [survivorCard, finalCutCard, firstCutCard],
  );

  const finishAll = useCallback(
    async (finalCuts: string[], finalCounters: Record<string, string>) => {
      setPhase("calculating");
      setCalcPct(36);
      setError("");
      const t1 = window.setTimeout(() => setCalcPct(74), 320);
      const t2 = window.setTimeout(() => setCalcPct(98), 650);

      if (quiz.emailGate === "before_result") {
        window.setTimeout(() => {
          setPhase("email");
          track("email_gate_viewed", { step: totalJourneySteps });
        }, 920);
        return () => {
          window.clearTimeout(t1);
          window.clearTimeout(t2);
        };
      }

      try {
        const res = await fetch("/api/tradeoff/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quizId: quiz.id, cuts: finalCuts, counterChoices: finalCounters }),
        });
        const body = (await res.json()) as { reading?: PublicTradeoffReading; error?: string };
        if (!res.ok || !body.reading) throw new Error(body.error || "Could not prepare your result.");
        window.setTimeout(() => {
          setReading(body.reading);
          setPhase("result");
        }, 860);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not prepare your result.");
        setPhase("counter");
      }
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    },
    [quiz.emailGate, quiz.id, totalJourneySteps, track],
  );

  function buildCutReaction(card: TradeoffCard): { tag: string; text: string } {
    const livePct = crowdStats.keptLaterPct[card.id];
    if (typeof livePct === "number" && crowdStats.totalPlays >= 50) {
      return {
        tag: `${livePct}% KEPT LONGER`,
        text: card.cutWhisper,
      };
    }
    return {
      tag: card.cutTag,
      text: card.cutWhisper,
    };
  }

  function handleCardTap(card: TradeoffCard) {
    if (slashingId || winnerId || phase !== "arena") return;

    if (isFinalDuel) {
      const loser = slots.find((c) => c.id !== card.id);
      if (!loser) return;
      setWinnerId(card.id);
      setSlashingId(loser.id);
      setWhisper({ tag: "SURVIVOR", text: card.keepWhisper, gold: true });
      setWhisperKey((k) => k + 1);
      playTradeoffSfx("survivor", muted);

      const nextCuts = [...cuts, loser.id];
      track("answer_selected", { questionId: `cut_${nextCuts.length}`, optionLabel: card.label, step: nextCuts.length });

      window.setTimeout(() => {
        setCuts(nextCuts);
        setSlashingId(null);
        setWinnerId(null);
        setCounterIdx(0);
        setPhase("counter");
      }, 620);
      return;
    }

    setSlashingId(card.id);
    setWhisper(buildCutReaction(card));
    setWhisperKey((k) => k + 1);
    playTradeoffSfx("cut", muted);

    const nextCuts = [...cuts, card.id];
    track("answer_selected", { questionId: `cut_${nextCuts.length}`, optionLabel: card.label, step: nextCuts.length });

    window.setTimeout(() => {
      setCuts(nextCuts);
      setSlashingId(null);
    }, 430);
  }

  function handleCounterPick(counterId: string, optionId: string, optionLabel: string) {
    if (lockedCounterOpt) return;
    setLockedCounterOpt(optionId);
    playTradeoffSfx("buy", muted);
    const nextCounters = { ...counterChoices, [counterId]: optionId };
    track("answer_selected", {
      questionId: `counter_${counterId}`,
      optionLabel,
      step: totalSteps + counterIdx + 1,
    });

    window.setTimeout(() => {
      setCounterChoices(nextCounters);
      setLockedCounterOpt(null);
      if (counterIdx + 1 < quiz.counterAttacks.length) {
        setCounterIdx(counterIdx + 1);
      } else {
        void finishAll(cuts, nextCounters);
      }
    }, 260);
  }

  function handleBack() {
    if (slashingId || winnerId || lockedCounterOpt) return;
    if (phase === "email") {
      setPhase("counter");
      setCounterIdx(quiz.counterAttacks.length - 1);
      return;
    }
    if (phase === "counter") {
      playTradeoffSfx("undo", muted);
      if (counterIdx > 0) {
        setCounterIdx(counterIdx - 1);
      } else {
        setPhase("arena");
        setCuts((prev) => prev.slice(0, -1));
        setWhisper(null);
      }
      return;
    }
    if (phase === "arena" && cuts.length > 0) {
      playTradeoffSfx("undo", muted);
      setCuts((prev) => prev.slice(0, -1));
      setWhisper(null);
    }
  }

  async function submitEmailGate(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const attr = session.current?.attribution ?? currentAttribution();
      const res = await fetch("/api/tradeoff/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: session.current?.id ?? crypto.randomUUID(),
          quizId: quiz.id,
          cuts,
          counterChoices,
          email: email.trim(),
          marketingConsent,
          source: attr.source,
          campaign: attr.campaign,
        }),
      });
      const body = (await res.json()) as { reportId?: string; emailQueued?: boolean; reading?: PublicTradeoffReading; error?: string };
      if (!res.ok || !body.reportId || !body.reading) throw new Error(body.error || "Please enter a valid email.");
      track("email_submitted", { questionId: quiz.id });
      if (body.emailQueued) setEmailedTo(email.trim());
      setSavedReportId(body.reportId);
      setReading(body.reading);
      setPhase("result");
      history.replaceState(null, "", `/reports/${body.reportId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your reading.");
    } finally {
      setBusy(false);
    }
  }

  const headline = isFinalDuel
    ? quiz.finalHeadline
    : justEnteredId
      ? quiz.challengerHeadline
      : queue.length === 0 && stepIndex > 0
        ? quiz.narrowHeadline
        : quiz.cutHeadline;

  const eyebrow = isFinalDuel
    ? "FINAL 1V1 · TAP TO KEEP"
    : queue.length > 0
      ? `CUT ${stepIndex + 1} OF ${totalSteps} · ${queue.length} WAITING`
      : `CUT ${stepIndex + 1} OF ${totalSteps} · FINAL STRETCH`;

  const currentCounter = quiz.counterAttacks[counterIdx];

  return (
    <div className={s.root}>
      <div className={s.app}>
        <header className={s.header}>
          {phase === "arena" && cuts.length === 0 ? (
            <Link className={s.iconBtn} href="/" aria-label="Home">
              ←
            </Link>
          ) : phase === "result" ? (
            <Link className={s.iconBtn} href="/" aria-label="Home">
              ←
            </Link>
          ) : (
            <button type="button" className={s.iconBtn} onClick={handleBack} aria-label="Undo last step">
              ←
            </button>
          )}

          <div
            className={s.segBar}
            aria-label={`Step ${Math.min(currentJourneyStep + 1, totalJourneySteps)} of ${totalJourneySteps}`}
          >
            {Array.from({ length: totalJourneySteps }).map((_, idx) => (
              <span
                key={idx}
                className={[
                  s.seg,
                  phase === "result" || phase === "email" || phase === "calculating" || idx < currentJourneyStep
                    ? s.segDone
                    : idx === currentJourneyStep
                      ? isFinalDuel || phase === "counter"
                        ? s.segFinal
                        : s.segActive
                      : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              />
            ))}
          </div>

          <button
            type="button"
            className={s.iconBtn}
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? "Unmute sound" : "Mute sound"}
          >
            {muted ? "✕" : "♪"}
          </button>
        </header>

        {phase === "arena" && (
          <div className={s.arena}>
            <div className={s.stageHead}>
              <span className={`${s.eyebrow} ${isFinalDuel ? s.eyebrowGold : justEnteredId ? s.eyebrowHot : ""}`}>
                {eyebrow}
              </span>
              <h1 className={s.title}>{headline}</h1>
            </div>

            {isFinalDuel ? (
              <div className={s.duelStack}>
                <span className={s.vsBadge}>VS</span>
                {slots.map((card) => {
                  const isSlashing = slashingId === card.id;
                  const isWinner = winnerId === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={Boolean(slashingId || winnerId)}
                      className={[
                        s.photoCard,
                        s.duelCard,
                        isSlashing ? s.cardSlashing : "",
                        isWinner ? s.cardWinner : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => handleCardTap(card)}
                    >
                      <img src={card.image} alt={card.label} className={s.photoImg} />
                      <div className={s.scrim} />
                      {card.priceTag && <span className={s.priceBadge}>{card.priceTag}</span>}
                      {isWinner && <span className={s.keptBadge}>KEPT FOREVER</span>}
                      {isSlashing && (
                        <div className={s.slashOverlay}>
                          <svg className={s.slashX} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round">
                            <path d="M14 14L50 50M50 14L14 50" />
                          </svg>
                          <span className={s.goneStamp}>GONE</span>
                        </div>
                      )}
                      <div className={s.photoMeta}>
                        <span className={s.photoTitle}>{card.label}</span>
                        <span className={s.photoSub}>{card.sublabel}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={slots.length === 3 ? s.grid3 : s.grid4}>
                {slots.map((card) => {
                  const isSlashing = slashingId === card.id;
                  const isNew = justEnteredId === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={Boolean(slashingId)}
                      className={[
                        s.photoCard,
                        isNew ? s.cardFlipIn : "",
                        isSlashing ? s.cardSlashing : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => handleCardTap(card)}
                    >
                      <img src={card.image} alt={card.label} className={s.photoImg} />
                      <div className={s.scrim} />
                      {card.priceTag && <span className={s.priceBadge}>{card.priceTag}</span>}
                      {isNew && !isSlashing && <span className={s.newBadge}>NEW</span>}
                      {isSlashing && (
                        <div className={s.slashOverlay}>
                          <svg className={s.slashX} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round">
                            <path d="M14 14L50 50M50 14L14 50" />
                          </svg>
                          <span className={s.goneStamp}>GONE</span>
                        </div>
                      )}
                      <div className={s.photoMeta}>
                        <span className={s.photoTitle}>{card.label}</span>
                        <span className={s.photoSub}>{card.sublabel}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className={s.footerSlot}>
              {whisper ? (
                <span key={whisperKey} className={s.whisperPill}>
                  <span className={`${s.whisperTag} ${whisper.gold ? s.whisperTagGold : ""}`}>{whisper.tag}</span>
                  <span>{whisper.text}</span>
                </span>
              ) : (
                <span className={s.quietNote}>
                  {isFinalDuel
                    ? "Tap the card you refuse to give up"
                    : `${quiz.durationLabel} · Tap any card to cross it out`}
                </span>
              )}
            </div>
          </div>
        )}

        {phase === "counter" && currentCounter && (
          <div className={s.counterWrap} key={currentCounter.id}>
            <div className={s.stageHead}>
              <span className={`${s.eyebrow} ${s.eyebrowGold}`}>{currentCounter.badge}</span>
              <h1 className={s.title} style={{ fontSize: 25 }}>
                {interpolateCounterText(currentCounter.headline, counterVars)}
              </h1>
              {currentCounter.subtext && (
                <p className={s.subHint}>{interpolateCounterText(currentCounter.subtext, counterVars)}</p>
              )}
            </div>

            {currentCounter.layout === "photo_swap" && survivorCard && finalCutCard && firstCutCard && (
              <div className={s.swapVisual}>
                <div className={s.swapSingle}>
                  <img src={survivorCard.image} alt={survivorCard.label} className={s.photoImg} />
                  <div className={s.scrim} />
                  <span className={s.priceBadge}>KEPT</span>
                  <div className={s.photoMeta}>
                    <span className={s.photoTitle} style={{ fontSize: 15 }}>
                      {survivorCard.label}
                    </span>
                  </div>
                </div>
                <span className={s.swapIcon} aria-hidden="true">
                  ⇄
                </span>
                <div className={s.swapPair}>
                  {[finalCutCard, firstCutCard].map((c) => (
                    <div className={s.swapMini} key={c.id}>
                      <img src={c.image} alt={c.label} className={s.photoImg} />
                      <div className={s.scrim} />
                      <div className={s.photoMeta}>
                        <span className={s.photoTitle}>{c.label}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={s.counterOpts}>
              {currentCounter.options.map((opt, idx) => {
                const label = interpolateCounterText(opt.label, counterVars);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(lockedCounterOpt)}
                    className={`${s.counterBtn} ${lockedCounterOpt === opt.id ? s.counterBtnSel : ""}`}
                    onClick={() => handleCounterPick(currentCounter.id, opt.id, label)}
                  >
                    <span className={s.counterLetter}>{String.fromCharCode(65 + idx)}</span>
                    <span>
                      <span className={s.counterLabel}>{label}</span>
                      {opt.detail && (
                        <span className={s.counterDetail}>{interpolateCounterText(opt.detail, counterVars)}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            {error && <div className={s.err}>{error}</div>}
          </div>
        )}

        {phase === "calculating" && (
          <div className={s.centerScreen} style={{ textAlign: "center" }}>
            <div className={s.loaderRing}>{calcPct}%</div>
            <h2 className={s.title} style={{ fontSize: 24, marginBottom: 6 }}>
              Reading your 9 cuts &amp; 3 pressure calls…
            </h2>
            <p className={s.subHint}>Comparing what you dropped first vs. what survived all 10 cards.</p>
          </div>
        )}

        {phase === "email" && survivorCard && (
          <div className={s.centerScreen}>
            <form className={s.emailCard} onSubmit={(e) => void submitEmailGate(e)}>
              <div className={s.emailThumbRow}>
                <img src={survivorCard.image} alt={survivorCard.label} className={s.emailThumb} />
                <div>
                  <span className={s.eyebrow} style={{ marginBottom: 2 }}>
                    10 CARDS DECODED
                  </span>
                  <h2 className={s.title} style={{ fontSize: 22 }}>
                    {survivorCard.label}
                  </h2>
                </div>
              </div>
              <p className={s.subHint}>
                Enter your email to see what cutting <strong>{finalCutCard?.label}</strong> at #9 plus your 3 pressure
                calls revealed — and save your private link.
              </p>
              <input
                type="email"
                required
                className={s.field}
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                autoFocus
              />
              <label className={s.consent}>
                <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} />
                <span>Email me occasional relationship insights and new quizzes. Optional, unsubscribe anytime.</span>
              </label>
              <div className={s.err}>{error}</div>
              <button type="submit" className={s.btn} disabled={busy || !email.trim()} style={{ marginTop: 6 }}>
                {busy ? "Revealing your reading…" : "See My Free Result →"}
              </button>
              <p className={s.legal}>
                We email you a private link to this result · 18+ self-reflection &amp; entertainment · <Link href="/privacy">Privacy policy</Link>
              </p>
            </form>
          </div>
        )}

        {phase === "result" && (
          <TradeoffReport
            reportId={savedReportId}
            quizId={quiz.id}
            plans={quiz.plans}
            initialReading={reading}
            pendingCuts={savedReportId ? undefined : cuts}
            pendingCounterChoices={savedReportId ? undefined : counterChoices}
            sessionId={session.current?.id}
            emailedTo={emailedTo}
            track={track}
            embedded
          />
        )}
      </div>
    </div>
  );
}
