"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatCents } from "@/lib/tradeoff-types";
import type {
  AttachmentStyleKey,
  PublicSceneQuiz,
  PublicSceneReading,
  SceneAccess,
  ScenePlanId,
} from "@/lib/scene-types";
import { currentAttribution } from "@/lib/traffic";
import { downloadSceneShareCard } from "./scene-share-card";
import s from "./scene.module.css";

type SceneReportResponse = {
  id: string;
  quizId: string;
  access: SceneAccess;
  orderStatus: string | null;
  checkoutReady: boolean;
  plans: PublicSceneQuiz["plans"];
  reading: PublicSceneReading;
};

export function SceneReport({
  reportId: initialReportId,
  quizId,
  plans: initialPlans,
  initialReading,
  pendingAnswers,
  pendingDuelWinner,
  sessionId,
  embedded = false,
}: {
  reportId: string | null;
  quizId: string;
  plans?: PublicSceneQuiz["plans"];
  initialReading?: PublicSceneReading;
  pendingAnswers?: Record<string, string>;
  pendingDuelWinner?: AttachmentStyleKey;
  sessionId?: string;
  embedded?: boolean;
}) {
  const [reportId, setReportId] = useState<string | null>(initialReportId);
  const [data, setData] = useState<SceneReportResponse | null>(null);
  const [reading, setReading] = useState<PublicSceneReading | undefined>(initialReading);
  const [plans, setPlans] = useState<PublicSceneQuiz["plans"] | undefined>(initialPlans);
  const [plan, setPlan] = useState<ScenePlanId>("full");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [savingCard, setSavingCard] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [error, setError] = useState("");
  const loggedView = useRef<string | null>(null);

  useEffect(() => {
    if (!reportId) return;
    let stopped = false;
    const paid = new URLSearchParams(location.search).get("payment") === "success";
    const load = async (attempt: number): Promise<void> => {
      try {
        const res = await fetch(`/api/scene/report/${encodeURIComponent(reportId)}${paid ? "?sync=1" : ""}`, {
          cache: "no-store",
        });
        const body = (await res.json()) as SceneReportResponse & { error?: string };
        if (stopped) return;
        if (!res.ok) {
          setError(body.error || "Could not load this report.");
          return;
        }
        setData(body);
        setReading(body.reading);
        setPlans(body.plans);
        if (paid && body.access === "free" && attempt < 10) {
          setTimeout(() => void load(attempt + 1), 2000);
          return;
        }
        if (paid && body.access !== "free") history.replaceState(null, "", `/reports/${reportId}`);
      } catch {
        if (!stopped) setError("Connection error. Please refresh.");
      }
    };
    void load(0);
    return () => {
      stopped = true;
    };
  }, [reportId]);

  useEffect(() => {
    if (!data || !reportId) return;
    const view = data.access === "free" ? "summary" : "full";
    if (loggedView.current === view) return;
    loggedView.current = view;
    void fetch(`/api/reports/${encodeURIComponent(reportId)}/viewed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view }),
    }).catch(() => undefined);
  }, [data, reportId]);

  const access: SceneAccess = data?.access ?? reading?.access ?? "free";

  async function saveShareCard() {
    if (!reading || savingCard) return;
    setSavingCard(true);
    setShareNote("");
    try {
      const mode = await downloadSceneShareCard(reading);
      setShareNote(mode === "shared" ? "Share sheet opened!" : "9:16 result card saved!");
    } catch {
      setShareNote("Screenshot your result above to share.");
    } finally {
      setSavingCard(false);
    }
  }

  async function startCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      let id = reportId;
      if (!id) {
        if (!pendingAnswers || !pendingDuelWinner) throw new Error("Please retake the quiz first.");
        const trimmed = email.trim();
        if (!trimmed) throw new Error("Enter your email to receive your private report link.");
        const attr = currentAttribution();
        const saved = await fetch("/api/scene/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: sessionId || crypto.randomUUID(),
            quizId,
            answers: pendingAnswers,
            duelWinner: pendingDuelWinner,
            email: trimmed,
            marketingConsent: false,
            source: attr.source,
            campaign: attr.campaign,
          }),
        });
        const savedBody = (await saved.json()) as { reportId?: string; reading?: PublicSceneReading; error?: string };
        if (!saved.ok || !savedBody.reportId) throw new Error(savedBody.error || "Please enter a valid email.");
        id = savedBody.reportId;
        setReportId(id);
        if (savedBody.reading) setReading(savedBody.reading);
        history.replaceState(null, "", `/reports/${id}`);
      }
      const res = await fetch("/api/scene/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: id, plan }),
      });
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || "Checkout is unavailable right now.");
      location.href = body.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open checkout.");
      setBusy(false);
    }
  }

  if (!reading) {
    return (
      <div className={s.cardBox}>
        <p className={s.secBody}>{error || "Loading your reading…"}</p>
      </div>
    );
  }

  const content = (
    <>
      <div className={s.resultHero}>
        <img src={reading.archetype.heroImage} alt={reading.archetype.name} className={s.photoImg} />
        <div className={s.duelScrim} />
        <span className={s.heroPill}>{reading.archetype.badge}</span>
        <div className={s.heroMeta}>
          <h1 className={s.heroName}>{reading.archetype.name}</h1>
          <p className={s.heroQuote}>{reading.archetype.oneLiner}</p>
        </div>
      </div>

      <div className={s.actionRow}>
        <button type="button" className={s.btnPrimary} onClick={() => void saveShareCard()} disabled={savingCard}>
          {savingCard ? "Rendering…" : "Save 9:16 Card"}
        </button>
        <Link className={s.btnGhost} href={`/quiz/${quizId}`}>
          Retake Quiz
        </Link>
      </div>
      {shareNote && <p className={s.legal} style={{ marginBottom: 10 }}>{shareNote}</p>}

      <div className={s.cardBox}>
        <h2 className={s.boxTitle}>Your 4-Axis Attachment Spectrum</h2>
        {reading.spectrum.map((row) => (
          <div className={s.barRow} key={row.key}>
            <span>{row.label}</span>
            <div className={s.barTrack}>
              <div
                className={`${s.barFill} ${row.key === reading.primaryStyle ? "" : s.barFillAlt}`}
                style={{ width: `${Math.max(8, row.pct)}%` }}
              />
            </div>
            <span style={{ textAlign: "right" }}>{row.pct}%</span>
          </div>
        ))}
      </div>

      <div className={s.cardBox}>
        <h2 className={s.boxTitle}>Your 6 Scene Reactions</h2>
        <div className={s.choiceStrip}>
          {reading.choices.map((c) => (
            <div className={s.choiceMini} key={c.sceneId}>
              <img src={c.image} alt={c.label} className={s.choiceMiniImg} />
              <span className={s.choiceMiniText}>{c.letter}. {c.label}</span>
            </div>
          ))}
        </div>
      </div>

      {reading.sections.map((sec) => (
        <div className={s.cardBox} key={sec.id}>
          {sec.tag && <div className={s.boxTitle}>{sec.tag}</div>}
          <h3 className={s.secTitle}>{sec.title}</h3>
          <p className={s.secHook}>{sec.hook}</p>
          {sec.locked ? (
            <p className={s.lockedPeek}>{sec.peek || "Unlock full breakdown below."}</p>
          ) : (
            <>
              {sec.body?.map((p, i) => (
                <p className={s.secBody} key={i}>{p}</p>
              ))}
              {sec.bullets && (
                <ul className={s.bulletList}>
                  {sec.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      ))}

      {access !== "full" && plans && (
        <form className={s.cardBox} onSubmit={(e) => void startCheckout(e)}>
          <div className={s.boxTitle}>UNLOCK FULL ATTACHMENT PLAYBOOK</div>
          <h3 className={s.secTitle}>See your full loop breakdown + 12 real-life scripts</h3>
          <div className={s.planGrid}>
            {(["basic", "full"] as ScenePlanId[]).map((pid) => {
              const p = plans[pid];
              const selected = plan === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  className={`${s.planCard} ${selected ? s.planCardSel : ""}`}
                  onClick={() => setPlan(pid)}
                >
                  <div className={s.planHead}>
                    <span>{p.name}</span>
                    <span>{formatCents(p.cents)}</span>
                  </div>
                  <p className={s.planBlurb}>{p.blurb}</p>
                </button>
              );
            })}
          </div>
          {!reportId && (
            <input
              type="email"
              required
              className={s.field}
              placeholder="Email for your permanent report link"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          )}
          {error && <div className={s.err}>{error}</div>}
          <button type="submit" className={s.btnPrimary} disabled={busy}>
            {busy ? "Opening secure checkout…" : `Unlock for ${formatCents(plans[plan].cents)} →`}
          </button>
          <p className={s.legal}>
            One-time payment · 18+ self-reflection &amp; entertainment · <Link href="/refunds">Refund policy</Link>
          </p>
        </form>
      )}
    </>
  );

  if (embedded) return content;
  return (
    <div className={`${s.root} ${s.rootReport}`}>
      <div className={`${s.frame} ${s.frameResult}`}>
        <header className={s.header}>
          <Link className={s.iconBtn} href="/" aria-label="Home">←</Link>
          <span className={s.chapterPill} style={{ marginBottom: 0 }}>SAVED REPORT</span>
          <span style={{ width: 34 }} />
        </header>
        {content}
      </div>
    </div>
  );
}
