"use client";

import LoveReflection, {type Reflection} from "./love-reflection";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  formatCents,
  type PublicTradeoffQuiz,
  type PublicTradeoffReading,
  type TradeoffAccess,
  type TradeoffPlanId,
} from "@/lib/tradeoff-types";
import { currentAttribution } from "@/lib/traffic";
import { downloadTradeoffShareCard } from "./tradeoff-share-card";
import s from "./tradeoff.module.css";

type ReportResponse = {
  reflection?: Reflection | null;
  id: string;
  quizId: string;
  access: TradeoffAccess;
  orderStatus: string | null;
  checkoutReady: boolean;
  plans: PublicTradeoffQuiz["plans"];
  reading: PublicTradeoffReading;
};

export type TradeoffTrack = (eventName: string, extra?: { questionId?: string; optionLabel?: string; step?: number }) => void;

export function TradeoffReport({
  reportId: initialReportId,
  quizId,
  plans: initialPlans,
  initialReading,
  pendingCuts,
  pendingCounterChoices,
  sessionId,
  emailedTo: initialEmailedTo = "",
  track,
  embedded = false,
}: {
  reportId: string | null;
  quizId: string;
  plans?: PublicTradeoffQuiz["plans"];
  initialReading?: PublicTradeoffReading;
  pendingCuts?: string[];
  pendingCounterChoices?: Record<string, string>;
  sessionId?: string;
  emailedTo?: string;
  track?: TradeoffTrack;
  embedded?: boolean;
}) {
  const [reportId, setReportId] = useState<string | null>(initialReportId);
  const [data, setData] = useState<ReportResponse | null>(null);
  const [reading, setReading] = useState<PublicTradeoffReading | undefined>(initialReading);
  const [plans, setPlans] = useState<PublicTradeoffQuiz["plans"] | undefined>(initialPlans);
  const [plan, setPlan] = useState<TradeoffPlanId>("full");
  const [email, setEmail] = useState("");
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [emailedTo, setEmailedTo] = useState(initialEmailedTo);
  const [handoffPath, setHandoffPath] = useState("");
  const [linkNote, setLinkNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [savingCard, setSavingCard] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [isTikTokWebView, setIsTikTokWebView] = useState(false);
  const viewed = useRef(false);
  const loggedServerView = useRef<string | null>(null);

  useEffect(() => {
    setIsTikTokWebView(/TikTok|BytedanceWebview|musical_ly/i.test(navigator.userAgent || ""));
  }, []);

  useEffect(() => {
    if (!reportId) return;
    let stopped = false;
    const params = new URLSearchParams(location.search);
    const paid = params.get("payment") === "success";
    if (paid) queueMicrotask(() => { if (!stopped) setConfirming(true); });

    const load = async (attempt: number): Promise<void> => {
      try {
        const res = await fetch(`/api/tradeoff/report/${encodeURIComponent(reportId)}${paid ? "?sync=1" : ""}`, {
          cache: "no-store",
        });
        const body = (await res.json()) as ReportResponse & { error?: string };
        if (stopped) return;
        if (!res.ok) {
          setError(body.error || "We couldn't open this reading.");
          setConfirming(false);
          return;
        }
        setData(body);
        setReading(body.reading);
        setPlans(body.plans);
        if (paid && body.access === "free" && attempt < 10) {
          setTimeout(() => void load(attempt + 1), 2000);
          return;
        }
        setConfirming(false);
        if (paid && body.access !== "free") history.replaceState(null, "", `/reports/${reportId}`);
      } catch {
        if (!stopped) {
          setError("Connection problem. Please refresh the page.");
          setConfirming(false);
        }
      }
    };
    void load(0);
    return () => { stopped = true; };
  }, [reportId]);

  useEffect(() => {
    if (reading && !viewed.current) {
      viewed.current = true;
      track?.("result_viewed", { questionId: quizId });
    }
  }, [reading, quizId, track]);

  useEffect(() => {
    if (!data || !reportId) return;
    const view = data.access === "free" ? "summary" : "full";
    if (loggedServerView.current === view) return;
    loggedServerView.current = view;
    void fetch(`/api/reports/${encodeURIComponent(reportId)}/viewed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view }),
    }).catch(() => undefined);
  }, [data, reportId]);

  // TikTok's browser does not share cookies with Safari or Chrome. Put a 24-hour private link in the address bar,
  // so "Open in browser" carries this result across. A purchase replaces it with the plain report address.
  const unpaid = data?.access === "free";
  useEffect(() => {
    if (!isTikTokWebView || !reportId || !unpaid || confirming) return;
    let stopped = false;
    void fetch("/api/report-handoff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportId }),
    })
      .then(async (res) => (res.ok ? ((await res.json()) as { path?: string }) : null))
      .then((body) => {
        if (stopped || !body?.path) return;
        setHandoffPath(body.path);
        history.replaceState(null, "", body.path);
      })
      .catch(() => undefined);
    return () => { stopped = true; };
  }, [isTikTokWebView, reportId, unpaid, confirming]);

  const access: TradeoffAccess = data?.access ?? reading?.access ?? "free";

  async function saveShareCard() {
    if (!reading || savingCard) return;
    setSavingCard(true);
    setShareNote("");
    try {
      const mode = await downloadTradeoffShareCard(reading);
      track?.("share_card_saved", { optionLabel: mode });
      setShareNote(mode === "shared" ? "Share sheet opened!" : "9:16 Story card saved!");
    } catch {
      setShareNote("Screenshot your result card above to share.");
    } finally {
      setSavingCard(false);
    }
  }

  async function ensureSavedReport(): Promise<string> {
    if (reportId) return reportId;
    if (!pendingCuts?.length) throw new Error("Please retake the quiz to save your reading.");
    const trimmed = email.trim();
    if (!trimmed) throw new Error("Enter your email so we can send your permanent report link.");
    const attr = currentAttribution();
    const res = await fetch("/api/tradeoff/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: sessionId || crypto.randomUUID(),
        quizId,
        cuts: pendingCuts,
        counterChoices: pendingCounterChoices,
        email: trimmed,
        marketingConsent,
        source: attr.source,
        campaign: attr.campaign,
      }),
    });
    const body = (await res.json()) as {
      reportId?: string;
      emailQueued?: boolean;
      plans?: PublicTradeoffQuiz["plans"];
      reading?: PublicTradeoffReading;
      error?: string;
    };
    if (!res.ok || !body.reportId) throw new Error(body.error || "Could not save your reading.");
    if (body.emailQueued) setEmailedTo(trimmed);
    setReportId(body.reportId);
    if (body.plans) setPlans(body.plans);
    if (body.reading) setReading(body.reading);
    history.replaceState(null, "", `/reports/${body.reportId}`);
    return body.reportId;
  }

  async function saveAndEmailLink() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await ensureSavedReport();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your reading.");
    } finally {
      setBusy(false);
    }
  }

  async function copyPrivateLink() {
    try {
      await navigator.clipboard.writeText(location.origin + handoffPath);
      setLinkNote("Copied. Paste it into Safari or Chrome. It works for 24 hours.");
    } catch {
      setLinkNote(emailedTo ? "Copying is blocked here. Use the link in your email." : "Copying is blocked here. Tap ··· → Open in browser.");
    }
  }

  async function checkout() {
    if (busy) return;
    setBusy(true);
    setError("");
    track?.("checkout_started", { optionLabel: plan });
    try {
      const savedId = await ensureSavedReport();
      const res = await fetch("/api/tradeoff/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: savedId, plan }),
      });
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || "Checkout is not available right now.");
      location.href = body.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout is not available right now.");
      setBusy(false);
    }
  }

  const content = (
    <div className={s.resultWrap}>
      {!reading ? (
        <div className={s.centerScreen} style={{ textAlign: "center" }}>
          <p className={s.subHint}>{error || "Opening your saved result…"}</p>
        </div>
      ) : (
        <>
          {confirming && (
            <div className={s.hintBanner}>Confirming your Stripe payment… this usually takes a few seconds.</div>
          )}

          <div className={s.heroFrame}>
            <img src={reading.survivor.image} alt={reading.survivor.label} className={s.heroPhoto} />
            <div className={s.heroScrim} />
            <span className={s.heroTopBadge}>
              {access === "free" ? "The Only Card You Kept" : "Full Report Unlocked"}
            </span>
            <div className={s.heroBottom}>
              <span className={s.heroArch}>{reading.archetype.name}</span>
              <h1 className={s.heroLabel}>{reading.survivor.label}</h1>
              <p className={s.heroSub}>{reading.archetype.oneLiner}</p>
            </div>
          </div>

          <button type="button" className={s.btnGhost} onClick={() => void saveShareCard()} disabled={savingCard}>
            {savingCard ? "Rendering 9:16 card…" : "Save 9:16 Story Card"}
          </button>
          {shareNote && <p className={s.quietNote} style={{ textAlign: "center", marginTop: -6 }}>{shareNote}</p>}

          {emailedTo && access === "free" && (
            <p className={s.quietNote} style={{ textAlign: "center" }}>
              We&apos;re sending a private link to {emailedTo}. It opens this result in any browser.
            </p>
          )}

          <div className={s.statsRow}>
            {reading.highlights.map((item) => (
              <div className={s.statBox} key={item.label}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>

          <div className={s.stripCard}>
            <h3>Your Cut Order</h3>
            <div className={s.stripList}>
              {reading.timeline.map((item) => (
                <div
                  key={`${item.cardId}-${item.roundLabel}`}
                  className={`${s.stripRow} ${item.status === "kept" ? s.stripRowKept : ""}`}
                >
                  <div className={s.stripThumbWrap}>
                    <img
                      src={item.image}
                      alt={item.label}
                      className={`${s.stripThumb} ${item.status === "dropped" ? s.stripThumbCut : ""}`}
                    />
                  </div>
                  <span className={`${s.stripName} ${item.status === "dropped" ? s.stripNameCut : ""}`}>
                    {item.label}
                  </span>
                  <span className={s.stripBadge}>{item.roundLabel}</span>
                </div>
              ))}
            </div>
          </div>

          {access !== "free" && data?.reflection && <LoveReflection key={data.id} id={data.id} initial={data.reflection} />}
          {reading.sections.map((section, idx) => (
            <div key={section.id}>
              {access === "free" && idx > 0 && !reading.sections[idx - 1].locked && section.locked && (
                <a
                  href="#unlock"
                  className={s.btn}
                  style={{ display: "block", textAlign: "center", textDecoration: "none", marginBottom: 14 }}
                  onClick={() => track?.("unlock_jump", { questionId: "inline" })}
                >
                  Unlock your full breakdown ↓
                </a>
              )}
              <div className={`${s.reportCard} ${section.locked ? s.locked : ""}`}>
                <h4>
                  <span>{section.title}</span>
                  {section.access === "free" && <span className={s.freePill}>FREE</span>}
                </h4>
                {section.tag && <div className={s.secTag}>{section.tag}</div>}
                {section.locked ? (
                  <>
                    <p className={s.hook}>{section.hook}</p>
                    <div className={s.peekWrap}>
                      {section.peek && <p className={s.peek}>{section.peek}</p>}
                      <p className={s.blurLine} aria-hidden="true">
                        Your full reading continues with the exact pattern behind the cards you cut first and kept last.
                      </p>
                      <div className={s.lockOverlay}>
                        🔒 {section.access === "basic" ? "Included in both plans" : "Complete Edition"}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {(section.body ?? []).map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                    {section.bullets && (
                      <ul className={s.bulletList}>
                        {section.bullets.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}

          {access === "free" && plans && (
            <div id="unlock" className={s.unlockBox}>
              <h2 className={s.title} style={{ fontSize: 23, marginBottom: 4 }}>
                Unlock your complete breakdown
              </h2>
              <p className={s.subHint} style={{ marginBottom: 14 }}>
                Built around the exact order you cut each card.
              </p>

              {(["full", "basic"] as const).map((id) => {
                const p = plans[id];
                return (
                  <button
                    key={id}
                    type="button"
                    className={`${s.planCard} ${plan === id ? s.planSel : ""}`}
                    onClick={() => {
                      setPlan(id);
                      track?.("plan_selected", { optionLabel: id });
                    }}
                  >
                    {p.badge && <span className={s.planBadge}>{p.badge}</span>}
                    <span className={s.radio} />
                    <span className={s.planInfo}>
                      <b>{p.name}</b>
                      <span>{p.blurb}</span>
                    </span>
                    <span className={s.planPrice}>{formatCents(p.cents)}</span>
                  </button>
                );
              })}

              <ul className={s.featList}>
                {plans[plan].bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>

              {!reportId && (
                <div className={s.inlineEmail}>
                  <label htmlFor="tradeoff-unlock-email">Where should we send your permanent report link?</label>
                  <input
                    id="tradeoff-unlock-email"
                    type="email"
                    className={s.field}
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                  <label className={s.consent}>
                    <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} />
                    <span>Email me occasional relationship insights and new quizzes. Optional, unsubscribe anytime.</span>
                  </label>
                </div>
              )}

              <button
                type="button"
                className={s.btn}
                disabled={busy || data?.checkoutReady === false}
                onClick={() => void checkout()}
              >
                {busy ? "Opening secure checkout…" : `Unlock now — ${formatCents(plans[plan].cents)}`}
              </button>
              <div className={s.err}>{error}</div>

              <div className={s.trust}>
                <span>🔒 Stripe Checkout</span>
                <span>Apple Pay · Link · Card</span>
                <span>One-time payment</span>
              </div>

              {isTikTokWebView && (
                <div className={s.tiktokTip}>
                  <strong>In TikTok&apos;s browser?</strong> You can pay by card or Link right here.{" "}
                  {!reportId ? (
                    <>
                      For Apple Pay, enter your email above and save your result first.
                      <button type="button" className={s.tipBtn} disabled={busy} onClick={() => void saveAndEmailLink()}>
                        Email me my private link
                      </button>
                    </>
                  ) : handoffPath ? (
                    <>
                      For Apple Pay, tap <strong>··· → Open in browser</strong>. Your result opens there too.
                      <button type="button" className={s.tipBtn} onClick={() => void copyPrivateLink()}>
                        Copy my private link
                      </button>
                    </>
                  ) : emailedTo ? (
                    <>For Apple Pay, open the private link we are emailing you.</>
                  ) : null}
                  {linkNote && <div role="status">{linkNote}</div>}
                </div>
              )}

              <p className={s.legal}>
                18+ · Entertainment &amp; self-reflection only. See our <a href="/refunds">refunds</a>,{" "}
                <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.
              </p>
            </div>
          )}

          {access !== "free" && (
            <p className={s.legal}>
              Your {plans?.[access]?.name ?? "report"} is unlocked and saved to this private link. Questions? Contact
              bruce@deeppersonaai.com.
            </p>
          )}
        </>
      )}
    </div>
  );

  if (embedded) return content;
  return (
    <div className={s.root}>
      <div className={s.app}>
        <header className={s.header}>
          <Link className={s.iconBtn} href="/" aria-label="Home">
            ←
          </Link>
          <div style={{ flex: 1, textAlign: "center", fontSize: 11, fontWeight: 800, letterSpacing: "0.16em", color: "var(--mute)" }}>
            DEEPPERSONA · RESULT
          </div>
          <div style={{ width: 34 }} />
        </header>
        {content}
      </div>
    </div>
  );
}
