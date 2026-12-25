"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  scoreSceneAnswers,
  type AttachmentStyleKey,
  type PublicSceneQuiz,
  type PublicSceneReading,
  type SceneOption,
} from "@/lib/scene-types";
import { currentAttribution, type Attribution } from "@/lib/traffic";
import { playTradeoffSfx } from "./tradeoff-sfx";
import { SceneReport } from "./scene-report";
import s from "./scene.module.css";

type Phase = "scenes" | "duel" | "calculating" | "result";

export function SceneQuiz({ quiz }: { quiz: PublicSceneQuiz }) {
  const [stepIdx, setStepIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [duelWinner, setDuelWinner] = useState<AttachmentStyleKey | null>(null);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [whisper, setWhisper] = useState<{ tag: string; text: string } | null>(null);
  const [phase, setPhase] = useState<Phase>("scenes");
  const [calcPct, setCalcPct] = useState(38);
  const [layoutMode, setLayoutMode] = useState<"wide" | "mobile">("wide");
  const [muted, setMuted] = useState(false);
  const [reading, setReading] = useState<PublicSceneReading | undefined>(undefined);
  const [error, setError] = useState("");
  const session = useRef<{ id: string; attribution: Attribution } | null>(null);

  useEffect(() => {
    for (const sc of quiz.scenes) {
      for (const opt of sc.options) {
        const img = new Image();
        img.src = opt.image;
      }
    }
    for (const card of Object.values(quiz.duelCards)) {
      const img = new Image();
      img.src = card.image;
    }
  }, [quiz]);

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

  const currentScene = quiz.scenes[stepIdx];
  const totalSteps = quiz.scenes.length + 1;
  const activeDot = phase === "scenes" ? stepIdx : quiz.scenes.length;
  const topTwo = useMemo(() => scoreSceneAnswers(quiz, answers).topTwo, [quiz, answers]);

  function handleOptionTap(opt: SceneOption) {
    if (pickingId || phase !== "scenes" || !currentScene) return;
    setPickingId(opt.id);
    setWhisper({ tag: opt.reactionTag, text: opt.reactionWhisper });
    playTradeoffSfx("buy", muted);

    const nextAnswers = { ...answers, [currentScene.id]: opt.id };
    track("answer_selected", { questionId: currentScene.id, optionLabel: opt.label, step: stepIdx + 1 });

    window.setTimeout(() => {
      setAnswers(nextAnswers);
      setPickingId(null);
      if (stepIdx + 1 < quiz.scenes.length) {
        setStepIdx(stepIdx + 1);
      } else {
        setPhase("duel");
      }
    }, 460);
  }

  async function handleDuelPick(style: AttachmentStyleKey) {
    if (pickingId || phase !== "duel") return;
    setPickingId(style);
    setDuelWinner(style);
    playTradeoffSfx("survivor", muted);
    track("answer_selected", { questionId: "duel", optionLabel: style, step: totalSteps });

    setPhase("calculating");
    setCalcPct(42);
    setError("");
    const t1 = window.setTimeout(() => setCalcPct(78), 280);
    const t2 = window.setTimeout(() => setCalcPct(99), 620);

    try {
      const res = await fetch("/api/scene/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quizId: quiz.id, answers, duelWinner: style }),
      });
      const body = (await res.json()) as { reading?: PublicSceneReading; error?: string };
      if (!res.ok || !body.reading) throw new Error(body.error || "Could not prepare your result.");
      window.setTimeout(() => {
        setReading(body.reading);
        setPickingId(null);
        setPhase("result");
      }, 820);
    } catch (err) {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setPickingId(null);
      setError(err instanceof Error ? err.message : "Could not prepare your result.");
      setPhase("duel");
    }
  }

  function handleBack() {
    if (pickingId) return;
    playTradeoffSfx("undo", muted);
    if (phase === "duel") {
      setPhase("scenes");
      setStepIdx(quiz.scenes.length - 1);
      return;
    }
    if (phase === "scenes" && stepIdx > 0) {
      setStepIdx(stepIdx - 1);
      setWhisper(null);
    }
  }

  const isResult = phase === "result";
  const frameClass = [
    s.frame,
    isResult ? s.frameResult : layoutMode === "wide" ? s.frameWide : s.frameMobilePreview,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={`${s.root} ${isResult ? s.rootReport : s.rootQuiz}`}>
      <div className={frameClass}>
        <header className={s.header}>
          {phase === "scenes" && stepIdx === 0 ? (
            <Link className={s.iconBtn} href="/" aria-label="Home">←</Link>
          ) : isResult ? (
            <Link className={s.iconBtn} href="/" aria-label="Home">←</Link>
          ) : (
            <button type="button" className={s.iconBtn} onClick={handleBack} aria-label="Previous scene">←</button>
          )}

          <div className={s.stepPills} aria-label={`Step ${Math.min(activeDot + 1, totalSteps)} of ${totalSteps}`}>
            {Array.from({ length: totalSteps }).map((_, idx) => (
              <span
                key={idx}
                className={[
                  s.stepDot,
                  isResult || phase === "calculating" || idx < activeDot
                    ? s.stepDotDone
                    : idx === activeDot
                      ? s.stepDotActive
                      : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              />
            ))}
          </div>

          <div className={s.headerRight}>
            {!isResult && (
              <div className={s.modeSwitch} role="group" aria-label="Canvas aspect preview">
                <button
                  type="button"
                  className={`${s.modeBtn} ${layoutMode === "wide" ? s.modeBtnActive : ""}`}
                  onClick={() => setLayoutMode("wide")}
                >
                  16:9 YT
                </button>
                <button
                  type="button"
                  className={`${s.modeBtn} ${layoutMode === "mobile" ? s.modeBtnActive : ""}`}
                  onClick={() => setLayoutMode("mobile")}
                >
                  9:16 TK
                </button>
              </div>
            )}
            <button
              type="button"
              className={s.iconBtn}
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? "✕" : "♪"}
            </button>
          </div>
        </header>

        {phase === "scenes" && currentScene && (
          <div className={s.stage} key={currentScene.id}>
            <div className={s.stageHead}>
              <span className={s.chapterPill}>{currentScene.chapter}</span>
              <h1 className={s.prompt}>{currentScene.prompt}</h1>
              {currentScene.subtext && <p className={s.subtext}>{currentScene.subtext}</p>}
            </div>

            <div className={s.grid}>
              {currentScene.options.map((opt) => {
                const isSelected = pickingId === opt.id;
                const isDimmed = Boolean(pickingId && pickingId !== opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(pickingId)}
                    className={[
                      s.polaroid,
                      isSelected ? s.polaroidSelected : "",
                      isDimmed ? s.polaroidDimmed : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => handleOptionTap(opt)}
                  >
                    <div className={s.photoBox}>
                      <img src={opt.image} alt={opt.label} className={s.photoImg} />
                      <span className={s.letterTag}>{opt.letter}</span>
                    </div>
                    <div className={s.captionBox}>
                      <span className={s.captionPill}>{opt.label}</span>
                      <span className={s.captionSub}>{opt.sublabel}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className={s.footerSlot}>
              {whisper ? (
                <span className={s.whisperPill} key={whisper.text}>
                  <span className={s.whisperTag}>{whisper.tag}</span>
                  <span>{whisper.text}</span>
                </span>
              ) : (
                <span className={s.quietNote}>{quiz.durationLabel} · Tap the photo that matches your gut reflex</span>
              )}
            </div>
          </div>
        )}

        {phase === "duel" && (
          <div className={s.stage} key="duel">
            <div className={s.stageHead}>
              <span className={s.chapterPill}>FINAL 1V1 · INSTINCT CHECK</span>
              <h1 className={s.prompt}>{quiz.duelPrompt}</h1>
              <p className={s.subtext}>{quiz.duelSubtext}</p>
            </div>

            <div className={s.duelGrid}>
              <span className={s.duelVs}>VS</span>
              {topTwo.map((styleKey) => {
                const card = quiz.duelCards[styleKey];
                return (
                  <button
                    key={styleKey}
                    type="button"
                    disabled={Boolean(pickingId)}
                    className={s.duelCard}
                    onClick={() => void handleDuelPick(styleKey)}
                  >
                    <img src={card.image} alt={card.title} className={s.photoImg} />
                    <div className={s.duelScrim} />
                    <div className={s.duelMeta}>
                      <span className={s.duelTitle}>{card.title}</span>
                      <span className={s.duelStatement}>{card.statement}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            {error && <div className={s.err}>{error}</div>}
            <div className={s.footerSlot}>
              <span className={s.quietNote}>Tap the instinct that feels truest when emotions spike</span>
            </div>
          </div>
        )}

        {phase === "calculating" && (
          <div className={s.centerScreen}>
            <div className={s.loaderRing}>{calcPct}%</div>
            <h2 className={s.prompt}>Mapping your 6 scene reflexes…</h2>
            <p className={s.subtext}>Scoring Avoidant, Anxious, Fearful-Avoidant &amp; Secure patterns.</p>
          </div>
        )}

        {phase === "result" && (
          <SceneReport
            reportId={null}
            quizId={quiz.id}
            plans={quiz.plans}
            initialReading={reading}
            pendingAnswers={answers}
            pendingDuelWinner={duelWinner ?? topTwo[0]}
            sessionId={session.current?.id}
            embedded
          />
        )}
      </div>
    </div>
  );
}
