import {
  interpolateCounterText,
  replayArena,
  type PublicTradeoffQuiz,
  type PublicTradeoffReading,
  type TradeoffAccess,
  type TradeoffCard,
  type TradeoffPlanId,
  type TradeoffSnapshot,
  type TradeoffSubmission,
  type TradeoffTimelineEntry,
} from "./tradeoff-types";
import { LIFE_ELIMINATION_ID, LOVE_ELIMINATION_ID, isTradeoffQuizId, publicTradeoffQuiz } from "./tradeoff-quizzes";

export const TRADEOFF_VERSION = 3;

export function isTradeoffPlanId(value: unknown): value is TradeoffPlanId {
  return value === "basic" || value === "full";
}

export function tradeoffPlanForAmount(quizId: string, cents: number): TradeoffPlanId | null {
  const quiz = publicTradeoffQuiz(quizId);
  if (!quiz) return null;
  if (cents === quiz.plans.basic.cents) return "basic";
  if (cents === quiz.plans.full.cents) return "full";
  return null;
}

export function parseTradeoffSubmission(
  quizId: unknown,
  rawCuts: unknown,
  rawCounterChoices: unknown,
): { ok: true; value: TradeoffSubmission; quiz: PublicTradeoffQuiz } | { ok: false; error: string } {
  if (typeof quizId !== "string" || !isTradeoffQuizId(quizId)) {
    return { ok: false, error: "This quiz is unavailable." };
  }
  const quiz = publicTradeoffQuiz(quizId)!;
  if (!Array.isArray(rawCuts) || !rawCuts.every((v) => typeof v === "string")) {
    return { ok: false, error: "Please complete all cuts first." };
  }
  const cuts = rawCuts as string[];
  const expected = quiz.cards.length - 1;
  if (cuts.length !== expected || new Set(cuts).size !== expected) {
    return { ok: false, error: `Please complete all ${expected} cuts first.` };
  }
  const replay = replayArena(quiz.cards, cuts);
  if (!replay.ok || !replay.survivor) {
    return { ok: false, error: replay.error || "Invalid cut sequence." };
  }
  if (!rawCounterChoices || typeof rawCounterChoices !== "object" || Array.isArray(rawCounterChoices)) {
    return { ok: false, error: "Please complete the 3 pressure questions." };
  }
  const rawCounters = rawCounterChoices as Record<string, unknown>;
  const counterChoices: Record<string, string> = {};
  for (const counter of quiz.counterAttacks) {
    const val = rawCounters[counter.id];
    if (typeof val !== "string" || !counter.options.some((opt) => opt.id === val)) {
      return { ok: false, error: "Please complete all 3 pressure questions." };
    }
    counterChoices[counter.id] = val;
  }

  return { ok: true, value: { quizId, cuts, counterChoices }, quiz };
}

type LoveMeaning = {
  archetypeKey: string;
  archetypeName: string;
  badge: string;
  oneLiner: string;
  keptWhy: string;
  cutEarlyMeaning: string;
  hiddenTrap: string;
  steadyMatch: string;
  drainMatch: string;
  scriptTrack: "pursue" | "withdraw";
};

const LOVE_MEANINGS: Record<string, LoveMeaning> = {
  calm: {
    archetypeKey: "peace_protector",
    archetypeName: "The Peace Protector",
    badge: "CALM OVER CHAOS",
    oneLiner: "You would rather lose fireworks than lose your nervous peace again.",
    keptWhy:
      "You protected Emotional Peace across all 10 cards because inconsistency drains you faster than anything else. Calm communication is not a bonus for you — it is the floor that lets you stay open.",
    cutEarlyMeaning:
      "Cutting Emotional Peace early suggests you still tolerate emotional ups and downs as long as the pull or devotion feels strong.",
    hiddenTrap:
      "Because you prize steadiness so highly, you can stay quiet too long when early red flags appear, hoping tension will settle on its own.",
    steadyMatch: "Partners who repair disagreements the same day, speak plainly when stressed, and keep a steady rhythm.",
    drainMatch: "Partners who go cold without explanation, test your patience during conflict, or treat drama as proof of passion.",
    scriptTrack: "withdraw",
  },
  priority: {
    archetypeKey: "chosen_first",
    archetypeName: "The Devotion Seeker",
    badge: "CHOSEN WITHOUT DOUBT",
    oneLiner: "You don't just want love — you want visible proof that you come first.",
    keptWhy:
      "Keeping First Priority across all 9 cuts proves that visible effort and responsiveness carry more weight for you than comfort, freedom, or smooth talk. Mixed signals hit you harder than blunt honesty.",
    cutEarlyMeaning:
      "Letting go of First Priority early shows you value autonomy or calm more than constant daily check-ins.",
    hiddenTrap:
      "When being chosen first sits above everything else, early intensity or fast texting can look like real reliability before consistency has been tested.",
    steadyMatch: "Partners who follow through on small promises, text when they say they will, and show effort without being chased.",
    drainMatch: "Partners who pursue hard in week one, then cool down the moment you start investing.",
    scriptTrack: "pursue",
  },
  spark: {
    archetypeKey: "intensity_anchor",
    archetypeName: "The Intensity Anchor",
    badge: "CHEMISTRY FIRST",
    oneLiner: "Without real pull and excitement, even a 'good on paper' match feels empty to you.",
    keptWhy:
      "Protecting Real Chemistry over all 9 rivals shows you refuse to settle into a polite roommate dynamic. You want genuine attraction across the table, not just logistics.",
    cutEarlyMeaning:
      "Dropping Real Chemistry early shows you have already learned that intense sparks mean little without trust and follow-through.",
    hiddenTrap:
      "Unpredictability often mimics chemistry. When spark outranks peace or loyalty, hot-and-cold daters can hook your attention faster than steady ones.",
    steadyMatch: "Partners who bring curiosity, playfulness, and physical warmth alongside clear intentions.",
    drainMatch: "Unpredictable daters whose push-pull rhythm keeps your adrenaline high while slowly draining your confidence.",
    scriptTrack: "pursue",
  },
  loyalty: {
    archetypeKey: "boundary_guardian",
    archetypeName: "The Boundary Guardian",
    badge: "TRUST IS EVERYTHING",
    oneLiner: "Once trust cracks, nothing else on the table can save the relationship for you.",
    keptWhy:
      "Protecting Total Loyalty over 9 other options shows clarity and safety outrank romance or excitement. You do not play guessing games well — you want to know exactly where you stand.",
    cutEarlyMeaning:
      "Cutting Total Loyalty before the final duel usually means you treat loyalty as baseline or another unmet craving feels sharper today.",
    hiddenTrap:
      "When loyalty is your sole survivor, minor ambiguities can trigger fast suspicion — making you test or pull back before someone actually crossed a line.",
    steadyMatch: "Transparent partners who introduce you naturally, set clear boundaries with exes, and never leave you guessing.",
    drainMatch: "Ambiguous daters who keep options open, guard their phone tightly, or dodge defining what you are.",
    scriptTrack: "withdraw",
  },
  depth: {
    archetypeKey: "deep_mirror",
    archetypeName: "The Deep Mirror",
    badge: "SEEN AT CORE",
    oneLiner: "Being with someone who doesn't really get you feels lonelier than being single.",
    keptWhy:
      "Protecting Deeply Understood to the end shows surface-level company drains you fast. You want a partner who notices subtle shifts and stays in the room for real conversations.",
    cutEarlyMeaning:
      "Cutting Deeply Understood early signals you prefer direct reliability and clear actions over long emotional talks.",
    hiddenTrap:
      "Craving deep resonance can make you bond quickly with articulate talkers who sound soulful late at night yet struggle to show up consistently in daily life.",
    steadyMatch: "Curious, emotionally fluent partners who remember small details and match deep talk with steady action.",
    drainMatch: "Charming talkers who share big confessions early and vanish when practical commitment arrives.",
    scriptTrack: "pursue",
  },
  freedom: {
    archetypeKey: "sovereign_heart",
    archetypeName: "The Sovereign Heart",
    badge: "LOVE WITHOUT CAGES",
    oneLiner: "Closeness only feels safe to you when you never feel trapped or monitored.",
    keptWhy:
      "Protecting Personal Freedom through all 9 cuts shows you love best when both people keep their own oxygen, routines, and identity. Feeling controlled shuts down your affection faster than distance ever could.",
    cutEarlyMeaning:
      "Dropping Personal Freedom early shows you are craving closeness and reassurance far more than solo space right now.",
    hiddenTrap:
      "Guarding freedom so fiercely can make normal requests for plans or clarity feel like pressure — prompting you to pull back right when a steady match wants to lean in.",
    steadyMatch: "Self-directed partners with full lives of their own who communicate cleanly without hovering.",
    drainMatch: "Partners who rely on constant reassurance or turn every solo evening into a test of loyalty.",
    scriptTrack: "withdraw",
  },
  wealth: {
    archetypeKey: "security_architect",
    archetypeName: "The Security Architect",
    badge: "STABLE GROUND",
    oneLiner: "You know financial stress wears down romance faster than lack of passion ever does.",
    keptWhy:
      "Protecting Financial Comfort past all 9 rivals reflects grounded realism: you want a partnership where money anxiety does not turn ordinary weeks into constant tension.",
    cutEarlyMeaning:
      "Dropping Financial Comfort early shows you trust yourself to earn stability — what you cannot manufacture alone is emotional reliability.",
    hiddenTrap:
      "Prioritizing material comfort over emotional alignment can tempt you to overlook quiet distance as long as daily life looks put-together from the outside.",
    steadyMatch: "Ambitious, transparent partners who talk openly about goals and share real responsibility.",
    drainMatch: "Partners who use lifestyle comfort to sidestep emotional presence or honest repair.",
    scriptTrack: "withdraw",
  },
  public: {
    archetypeKey: "unhidden_partner",
    archetypeName: "The Unhidden Partner",
    badge: "PROUD & VISIBLE",
    oneLiner: "You are done being anyone's quiet option or half-claimed secret.",
    keptWhy:
      "Keeping Proud & Public as your sole survivor proves clarity and open commitment matter deeply to you. You want someone visibly glad to stand beside you in daylight, not only in private texts.",
    cutEarlyMeaning:
      "Cutting Proud & Public early shows you care far more about how love feels behind closed doors than how it looks to everyone else.",
    hiddenTrap:
      "When public validation becomes the main proof of devotion, you can feel anxious with genuinely private partners — or miss quiet friction inside the relationship.",
    steadyMatch: "Direct partners who integrate you naturally into their real-world circle without hesitation.",
    drainMatch: "Situationship partners who compartmentalize you from friends, plans, and future talk.",
    scriptTrack: "pursue",
  },
  humor: {
    archetypeKey: "joy_anchor",
    archetypeName: "The Best-Friend Lover",
    badge: "LIGHTNESS & WARMTH",
    oneLiner: "If you can't laugh through hard weeks together, nothing else on paper lasts.",
    keptWhy:
      "Protecting Endless Laughter over all 9 cards shows emotional lightness is how you survive real stress. You do not want a heavy, high-maintenance romance — you want a teammate who makes ordinary Tuesdays bright.",
    cutEarlyMeaning:
      "Cutting Endless Laughter shows that when stakes feel high, you prioritize safety and loyalty over fun.",
    hiddenTrap:
      "Leaning on humor to keep things light can make you deflect serious disagreements until small frustrations pile up quietly.",
    steadyMatch: "Playful, warm partners who can laugh easily and still stay grounded when hard topics come up.",
    drainMatch: "Chronically tense or hyper-critical partners who turn minor hiccups into heavy moods.",
    scriptTrack: "pursue",
  },
  future: {
    archetypeKey: "vision_builder",
    archetypeName: "The Life Builder",
    badge: "SAME DIRECTION",
    oneLiner: "Chemistry is easy to find — wanting the exact same life is what actually endures.",
    keptWhy:
      "Protecting Shared Future past every challenger proves you are done investing years into dead-end timing. You look past tonight's spark to ask whether two lives genuinely fit together.",
    cutEarlyMeaning:
      "Cutting Shared Future shows you judge relationships by how steady and alive they feel right now rather than five-year checklists.",
    hiddenTrap:
      "Screening hard for long-term alignment can make you stay too long with someone who shares your goals on paper even when daily warmth feels flat.",
    steadyMatch: "Intentional partners who back up long-term talk with consistent weekly effort.",
    drainMatch: "Dreamers who talk passionately about the future while dodging small commitments today.",
    scriptTrack: "withdraw",
  },
};

const LOVE_SCRIPTS: Record<"pursue" | "withdraw", string[]> = {
  pursue: [
    "Slow reply check-in: \"Hey, no pressure if today got hectic — let me know by tonight if Friday still works so I can plan my evening.\"",
    "Warm weekend turns quiet: \"I really enjoyed this weekend. Things felt quieter this week — everything good on your end?\"",
    "Naming mixed signals: \"I like spending time with you, and I do best with clear energy. Are you actually in the headspace to date right now?\"",
    "Stopping a double-text spiral: Put the phone down for 3 hours and ask: \"Am I texting to connect, or texting to calm my own worry?\"",
    "Clarifying exclusivity: \"I'm enjoying getting to know you and I'm not interested in keeping things vague long-term. Where is your head at?\"",
    "Last-minute cancel: \"Thanks for letting me know — get some rest. Tell me what day next week works so we can lock it in.\"",
    "Asking for heads-up cleanly: \"I don't need constant texting, just a quick heads-up when your week gets slammed.\"",
    "Ending a push-pull loop: \"I'm noticing a pattern where we get close and then go quiet. That doesn't work for me, so I'm going to step back.\"",
    "When they ask for space: \"Take the evening to recharge. Let's catch up Thursday — let me know what time works.\"",
    "De-escalating a sharp tone: \"I want to solve this together, not argue over who's right. Can we reset and talk calmly?\"",
    "Boundary on exes: \"I don't police friendships, and I also need clear boundaries with exes to feel comfortable moving forward.\"",
    "Clean walk-away: \"I've appreciated our time together, and I realize we want different levels of consistency. Wishing you the best.\"",
  ],
  withdraw: [
    "Before shutting down: \"I caught myself pulling back today because it felt quiet — wanted to say that plainly instead of going cold.\"",
    "Asking for space kindly: \"My week is intense and I'm low on battery. I need tonight solo, and I'd love to call tomorrow evening.\"",
    "Pausing during conflict: \"I'm feeling tense and need 30 minutes to think clearly — I'm not walking away, I'll come right back.\"",
    "Receiving a compliment: \"Thank you for saying that — I'm not always great at taking it in, and it genuinely means a lot.\"",
    "Naming your pace early: \"I warm up gradually — not because I'm unsure, just because I let consistency speak first.\"",
    "Protecting solo evenings: \"I really like where this is going, and keeping two solo evenings a week helps me show up better for us.\"",
    "Reconnecting after canceling: \"Sorry to miss tonight — I still want to see you. How does Saturday afternoon look?\"",
    "Surfacing small friction early: \"Something small bugged me earlier and I'd rather mention it while it's easy than let it sit.\"",
    "Honesty instead of distance: \"I notice I want to pull away when things get real. I'm working on staying present and talking it through.\"",
    "Direct boundary: \"I do best with plain honesty rather than guessing. If something feels off, tell me straight.\"",
    "Early alignment check: \"How do you usually like to handle disagreements — talk right away or cool down first?\"",
    "Clean ending without ghosting: \"I've enjoyed getting to know you, and I don't feel the long-term fit. Wanted to tell you directly.\"",
  ],
};

type LifeMeaning = {
  archetypeKey: string;
  archetypeName: string;
  badge: string;
  oneLiner: string;
  keptWhy: string;
  cutEarlyMeaning: string;
  blindSpot: string;
  resetRules: string[];
};

const LIFE_MEANINGS: Record<string, LifeMeaning> = {
  freedom: {
    archetypeKey: "sovereign_architect",
    archetypeName: "The Sovereign Architect",
    badge: "OWNERSHIP FIRST",
    oneLiner: "You would give up comfort or applause before handing anyone control of your time.",
    keptWhy:
      "Protecting Financial Freedom across all 10 cards shows that feeling boxed in drains you faster than hard work ever does. Money matters to you primarily as an exit ticket from obligation.",
    cutEarlyMeaning:
      "Cutting Financial Freedom early reveals you either feel confident earning your own way or crave something money cannot buy right now.",
    blindSpot:
      "When autonomy sits above everything else, self-reliance can quietly harden into isolation — postponing help, rest, or deeper commitment until you feel 'fully set.'",
    resetRules: [
      "Audit one recurring commitment draining 5+ hours a week for low return — cut or renegotiate it this month.",
      "Define your real 'enough' number in writing so chasing freedom doesn't become an endless moving target.",
      "Protect two unhurried hours weekly with people you never have to impress.",
    ],
  },
  health: {
    archetypeKey: "fortress_builder",
    archetypeName: "The Fortress Builder",
    badge: "PROTECT THE FLOOR",
    oneLiner: "You cannot enjoy the upside until the foundation is locked down for good.",
    keptWhy:
      "Keeping Unbreakable Health past all 9 challengers shows you think in decades, not weekends. Protecting energy and family stability gives you the calm required to enjoy everything else.",
    cutEarlyMeaning:
      "Cutting Unbreakable Health before the end suggests you currently treat health as a given while chasing relief, love, or leverage more acutely.",
    blindSpot:
      "When downside protection leads every call, you can wait too long for 100% certainty — letting high-upside windows pass while over-preparing.",
    resetRules: [
      "Cap your downside on one postponed goal (fixed time or budget limit), then run a 14-day test.",
      "Treat sleep and daily movement as immovable calendar blocks rather than what is left after work.",
      "Write one contingency plan for your biggest worry, then close the mental loop.",
    ],
  },
  love: {
    archetypeKey: "bond_keeper",
    archetypeName: "The Bond Keeper",
    badge: "PEOPLE OVER STATUS",
    oneLiner: "A massive win feels strangely hollow to you if nobody real is waiting to share it.",
    keptWhy:
      "Protecting One Loyal Love through all 9 cuts proves belonging sits beneath every ambition you carry. Even when you talk practical strategy, your true anchor is who stands beside you.",
    cutEarlyMeaning:
      "Cutting One Loyal Love early reflects a fiercely self-directed season — you want your own ground solid before tying your life to someone else.",
    blindSpot:
      "Valuing loyalty so deeply can keep you invested in one-sided dynamics far longer than the facts justify.",
    resetRules: [
      "Double the time you spend with the 3 people who consistently show up, and stop chasing people who keep score.",
      "Voice one honest boundary this week instead of swallowing discomfort to keep the peace.",
      "Keep one solo weekly ritual that belongs strictly to you.",
    ],
  },
  calm: {
    archetypeKey: "quiet_restorer",
    archetypeName: "The Quiet Restorer",
    badge: "PEACE OVER NOISE",
    oneLiner: "Your 9 cuts show you've been carrying heavier invisible weight than people around you realize.",
    keptWhy:
      "Protecting Zero 2 AM Anxiety over money, love, and status reveals what you are actually starved for today: mental quiet, real rest, and stepping off the constant loop of overthinking.",
    cutEarlyMeaning:
      "Cutting Zero Anxiety early shows you would rather live with pressure than give up ambition, connection, or autonomy.",
    blindSpot:
      "When relief becomes the loudest craving, short-term avoidance can look tempting — putting off one hard conversation today that would actually buy real peace next month.",
    resetRules: [
      "Close one open loop you have delayed for over 30 days — one message, one boundary, or one clean no.",
      "Set a hard mental cutoff 60 minutes before sleep: put tomorrow's top 3 tasks on paper so your mind stops rehearsing them at 2 AM.",
      "Cut one high-noise input (doomscrolling or obligation chats) for 7 days and measure your baseline calm.",
    ],
  },
  reset: {
    archetypeKey: "chapter_rewriter",
    archetypeName: "The Unfinished Chapter",
    badge: "CLOSURE SEEKER",
    oneLiner: "One past fork in the road is still quietly steering the choices you make today.",
    keptWhy:
      "Protecting Rewrite One Regret past money, health, and love is rare and deeply telling: an unresolved past decision still takes up active mental rent every week.",
    cutEarlyMeaning:
      "Cutting Rewrite One Regret immediately shows strong forward bias — even messy past choices feel like part of who you are now.",
    blindSpot:
      "Replaying 'what if' drains focus from today's actual leverage, making new decisions feel heavier and slower than they need to be.",
    resetRules: [
      "Write down the single lesson that past choice taught you in 2 sentences, then treat the tuition as fully paid.",
      "Make one clean forward bet this month using that exact lesson instead of avoiding risk altogether.",
      "Notice when nostalgia disguises itself as hesitation on a current decision.",
    ],
  },
  roam: {
    archetypeKey: "horizon_driver",
    archetypeName: "The Horizon Driver",
    badge: "FREEDOM TO MOVE",
    oneLiner: "You measure wealth in open horizons and lived experiences, not staying parked in one lane.",
    keptWhy:
      "Keeping Live Anywhere as your sole survivor proves stagnation wears you down faster than uncertainty. You want a life with room to reinvent scenery, routines, and possibilities.",
    cutEarlyMeaning:
      "Cutting Live Anywhere early shows roots, stability, or close people matter far more to you than endless novelty.",
    blindSpot:
      "Chasing fresh horizons can tempt you to leave good things right when the exciting beginning turns into steady building.",
    resetRules: [
      "Plan one deliberate change of environment this quarter without blowing up what is already working.",
      "Pick one long-term craft or relationship worth sticking through the quiet middle phase.",
      "Audit whether a desire to move is curiosity — or avoiding one uncomfortable local conversation.",
    ],
  },
  mastery: {
    archetypeKey: "quiet_strategist",
    archetypeName: "The Craft Master",
    badge: "SKILL IS LEVERAGE",
    oneLiner: "You trust rare ability you can carry anywhere more than luck or passive comfort.",
    keptWhy:
      "Protecting Top 0.1% Skill past money and ease shows pride in real capability: you want leverage nobody can take away from you.",
    cutEarlyMeaning:
      "Cutting Top 0.1% Skill early shows applause and status matter far less to you than peace, time, or people.",
    blindSpot:
      "Chasing excellence can push you to keep moving the goalpost — rarely pausing long enough to enjoy what you have already built.",
    resetRules: [
      "Pick ONE high-leverage craft for the next 90 days instead of dividing focus across five interesting projects.",
      "Ship one imperfect version this week instead of polishing behind closed doors.",
      "Measure progress by real output rather than comparison with people ten years ahead.",
    ],
  },
  truth: {
    archetypeKey: "truth_reader",
    archetypeName: "The Pattern Reader",
    badge: "ZERO BLIND SPOTS",
    oneLiner: "Being blindsided is the one mistake you refuse to repeat.",
    keptWhy:
      "Protecting Spot Any Lie over all 9 rivals reveals how deeply clarity matters to you. You can handle hard truths easily — what drains you is hidden motives and wasted trust.",
    cutEarlyMeaning:
      "Cutting Spot Any Lie shows you'd rather live with human mystery than carry the burden of reading every room.",
    blindSpot:
      "Staying hyper-alert for hidden motives can keep your guard up even with genuinely steady people.",
    resetRules: [
      "Test trust in small, observable steps instead of expecting total proof upfront.",
      "Watch consistency over 30 days rather than trying to decode every single text or expression.",
      "Ask direct questions plainly instead of running silent loyalty tests.",
    ],
  },
  youth: {
    archetypeKey: "momentum_driver",
    archetypeName: "The Energy Investor",
    badge: "VITALITY FIRST",
    oneLiner: "You measure real wealth in waking energy and lived decades, not numbers on a screen.",
    keptWhy:
      "Protecting Peak Energy to 65 past money and comfort shows you refuse to sleepwalk through your best years. You want the physical stamina to actually enjoy what you build.",
    cutEarlyMeaning:
      "Cutting Peak Energy shows peace, security, or loved ones outweigh staying young forever.",
    blindSpot:
      "Sprinting hard on momentum can tempt you to overlook recovery until burnout forces a stop.",
    resetRules: [
      "Cut the single biggest energy leak in your week (late scrolling, draining obligations, or broken sleep).",
      "Spend earlier on experiences that hit differently while energy is high.",
      "Schedule recovery before exhaustion hits.",
    ],
  },
  friends: {
    archetypeKey: "circle_keeper",
    archetypeName: "The Inner Circle Keeper",
    badge: "CHOSEN FAMILY",
    oneLiner: "Your real safety net isn't a bank balance — it's the handful of people who never flinch.",
    keptWhy:
      "Protecting 5 Ride-or-Die Friends over all 9 cards is rare and grounded: you know genuine, zero-drama loyalty outlasts trends, titles, and even rough romantic chapters.",
    cutEarlyMeaning:
      "Cutting 5 Ride-or-Die Friends shows you're fiercely focused on a personal or romantic pillar in this chapter.",
    blindSpot:
      "Being the dependable friend can trap you in absorbing everyone else's crises while hiding your own.",
    resetRules: [
      "Put a standing monthly date on the calendar with your 3 closest friends — never leave it to 'someday.'",
      "Let one close friend help you with something real this month instead of always being the strong one.",
      "Quietly pull back energy from acquaintances who only reach out when they need something.",
    ],
  },
};

function buildTimeline(cards: TradeoffCard[], cuts: string[], survivor: TradeoffCard): TradeoffTimelineEntry[] {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const total = cuts.length;
  const entries: TradeoffTimelineEntry[] = cuts.map((id, idx) => {
    const c = byId.get(id)!;
    const roundLabel = idx === 0 ? "1st Cut" : idx === total - 1 ? "Final 1v1 Cut" : `Cut #${idx + 1}`;
    return { cardId: c.id, label: c.label, image: c.image, status: "dropped", roundLabel, order: idx + 1 };
  });
  entries.push({
    cardId: survivor.id,
    label: survivor.label,
    image: survivor.image,
    status: "kept",
    roundLabel: "Kept Forever",
    order: total + 1,
  });
  return entries;
}

function buildLoveSnapshot(quiz: PublicTradeoffQuiz, submission: TradeoffSubmission): TradeoffSnapshot {
  const replay = replayArena(quiz.cards, submission.cuts);
  const byId = new Map(quiz.cards.map((c) => [c.id, c]));
  const survivor = replay.survivor ?? quiz.cards[0];
  const firstCut = byId.get(submission.cuts[0]) ?? quiz.cards[1];
  const finalCut = byId.get(submission.cuts[submission.cuts.length - 1]) ?? quiz.cards[2];

  const survivorInfo = LOVE_MEANINGS[survivor.id] ?? LOVE_MEANINGS.calm;
  const firstCutInfo = LOVE_MEANINGS[firstCut.id] ?? LOVE_MEANINGS.freedom;
  const finalCutInfo = LOVE_MEANINGS[finalCut.id] ?? LOVE_MEANINGS.loyalty;
  const timeline = buildTimeline(quiz.cards, submission.cuts, survivor);

  const swapChoice = submission.counterChoices.swap ?? "hold";
  const crackChoice = submission.counterChoices.crack ?? "bend";
  const habitChoice = submission.counterChoices.habit ?? "voice";

  const habitMap: Record<string, string> = {
    voice: "staying quiet when something genuinely bothered you",
    trust: "holding back how much you actually cared",
    routine: "letting your own schedule revolve around their mood",
    clarity: "avoiding asking where the relationship was actually going",
  };
  const quietHabit = habitMap[habitChoice] ?? habitMap.voice;

  const swapVerdict =
    swapChoice === "trade"
      ? `In Counter-Attack #1, you actually gave up ${survivor.label} to reclaim ${finalCut.label} & ${firstCut.label} — proving you aren't looking for one extreme; you're trying to avoid feeling shortchanged on balance.`
      : `In Counter-Attack #1, you refused to trade ${survivor.label} even for BOTH ${finalCut.label} & ${firstCut.label} back — confirming ${survivor.label} is a true hard floor, not an impulse click.`;
  const crackVerdict =
    crackChoice === "bend"
      ? `Yet in Counter-Attack #2, you admitted that when chemistry hits hard, you still stay and hope someone grows into ${survivor.label} — that gap between what you protect in theory and what you accept in person is the exact leak.`
      : `In Counter-Attack #2, you backed your choice with action — willing to walk away early whenever strong attraction clashes with ${survivor.label}.`;

  const vars = { survivor: survivor.label, final_cut: finalCut.label, first_cut: firstCut.label };
  const shareQuote = `Out of 10 love cards, I cut ${firstCut.label} first, sacrificed ${finalCut.label} in the final 1v1, and kept only ${survivor.label}.`;

  const sections: TradeoffSnapshot["sections"] = [
    {
      id: "survivor_core",
      title: `Why ${survivor.label} outlasted all 9 rivals`,
      access: "free",
      tag: survivorInfo.badge,
      hook: survivorInfo.oneLiner,
      body: [
        survivorInfo.keptWhy,
        `Across 10 cards and 9 consecutive cuts — ending with ${survivor.label} beating ${finalCut.label} in the final 1v1 — your instincts made one non-negotiable unmistakably clear.`,
      ],
    },
    {
      id: "first_cut",
      title: `What cutting ${firstCut.label} first exposed`,
      access: "free",
      tag: "1ST CUT + COUNTER-ATTACK",
      hook: `You eliminated ${firstCut.label} on Cut #1 without flinching.`,
      body: [firstCutInfo.cutEarlyMeaning, swapVerdict],
    },
    {
      id: "final_duel_conflict",
      title: `Your 1v1 tension: ${survivor.label} vs. ${finalCut.label}`,
      access: "basic",
      tag: `FINAL 1V1 · SACRIFICED ${finalCut.label.toUpperCase()}`,
      hook: `You carried ${finalCut.label} past 8 other cards, then killed it in the final duel to save ${survivor.label}.`,
      peek: interpolateCounterText(
        `Combined with your Counter-Attack #2 call, this explains why you keep ending up where {{survivor}} feels strong while...`,
        vars,
      ),
      body: [
        `In a 10-card elimination, the runner-up you killed at Cut #9 (${finalCut.label}) exposes the exact bargain you make in real dating.`,
        `Choosing ${survivor.label} over ${finalCut.label} means whenever a connection feels rich in ${survivor.label.toLowerCase()}, you quietly accept far less ${finalCut.label.toLowerCase()} than you genuinely need.`,
        finalCutInfo.cutEarlyMeaning,
        crackVerdict,
      ],
    },
    {
      id: "blind_spot",
      title: "Your quiet sacrifice & match dynamics",
      access: "basic",
      tag: "PRESSURE PATTERN",
      hook: `Under pressure, your default trade-off in past relationships was ${quietHabit}.`,
      peek: `Paired with protecting ${survivor.label} above all else, this exact habit tends to attract...`,
      body: [
        survivorInfo.hiddenTrap,
        `Giving up ${quietHabit} to keep the peace creates a hidden trap: the other person never sees your real floor until you are already drained.`,
        `Who steadies you: ${survivorInfo.steadyMatch}`,
        `Who drains you fastest: ${survivorInfo.drainMatch}`,
      ],
    },
    {
      id: "scripts",
      title: "12 Copy-Ready Texting & Boundary Scripts",
      access: "full",
      tag: "COMPLETE PLAYBOOK",
      hook: `Direct, calm messages built for someone who protects ${survivor.label} and refuses guessing games.`,
      peek: `Word-for-word replies for 2-day silence, mixed signals, and holding your ${survivor.label.toLowerCase()} floor without chasing...`,
      body: [`Use these concrete, low-drama scripts whenever a connection starts feeling unclear or off-balance:`],
      bullets: LOVE_SCRIPTS[survivorInfo.scriptTrack],
    },
    {
      id: "filter_plan",
      title: "Your 30-Day Early-Dating Filter",
      access: "full",
      tag: "ACTION CHECKLIST",
      hook: `4 concrete checks so you never trade away ${finalCut.label} just to chase ${survivor.label}.`,
      peek: `Check #1 watches ordinary-Tuesday follow-through before attachment sets in...`,
      body: [`Apply these four checks over your next 30 days of dating or relationship repair:`],
      bullets: [
        `Check 1 — Watch ${survivor.label} on ordinary weekdays: Notice whether it shows up consistently after week 3.`,
        `Check 2 — Keep a floor for ${finalCut.label}: Reaching Cut #9 means you genuinely need it. Never excuse its absence just because attraction is high.`,
        `Check 3 — Interrupt ${quietHabit} once this week: Voice one small honest preference while the stakes are low.`,
        `Check 4 — Hold a 24-hour calm rule on mixed signals: Wait one steady cycle, then send one plain question.`,
      ],
    },
  ];

  return {
    version: TRADEOFF_VERSION,
    quizId: quiz.id,
    quizTitle: quiz.title,
    theme: quiz.theme,
    submission,
    archetype: {
      key: survivorInfo.archetypeKey,
      name: survivorInfo.archetypeName,
      badge: survivorInfo.badge,
      oneLiner: survivorInfo.oneLiner,
    },
    survivor: { id: survivor.id, label: survivor.label, image: survivor.image, sublabel: survivor.sublabel },
    highlights: [
      { label: "Kept Forever", value: survivor.label },
      { label: "1st Cut", value: firstCut.label },
      { label: "Final 1v1 Cut", value: finalCut.label },
    ],
    timeline,
    shareQuote,
    sections,
  };
}

function buildLifeSnapshot(quiz: PublicTradeoffQuiz, submission: TradeoffSubmission): TradeoffSnapshot {
  const replay = replayArena(quiz.cards, submission.cuts);
  const byId = new Map(quiz.cards.map((c) => [c.id, c]));
  const survivor = replay.survivor ?? quiz.cards[0];
  const firstCut = byId.get(submission.cuts[0]) ?? quiz.cards[1];
  const finalCut = byId.get(submission.cuts[submission.cuts.length - 1]) ?? quiz.cards[2];

  const survivorInfo = LIFE_MEANINGS[survivor.id] ?? LIFE_MEANINGS.freedom;
  const firstCutInfo = LIFE_MEANINGS[firstCut.id] ?? LIFE_MEANINGS.roam;
  const finalCutInfo = LIFE_MEANINGS[finalCut.id] ?? LIFE_MEANINGS.health;
  const timeline = buildTimeline(quiz.cards, submission.cuts, survivor);

  const swapChoice = submission.counterChoices.swap ?? "hold";
  const yearsChoice = submission.counterChoices.years ?? "keep_years";
  const driveChoice = submission.counterChoices.drive ?? "autonomy";

  const swapNote =
    swapChoice === "trade"
      ? `In Counter-Attack #1, you traded ${survivor.label} back for BOTH ${finalCut.label} & ${firstCut.label} — showing you hate feeling lopsided and secretly crave a balanced floor.`
      : `In Counter-Attack #1, you refused to trade ${survivor.label} even for two cards back — proving it is your true non-negotiable anchor.`;
  const yearsNote =
    yearsChoice === "sell_years"
      ? `In the 5-Year Devil's Deal, you paid 5 years off your lifespan to win back ${finalCut.label}. You optimize for intensity and fullness today over hoarding cautious years later.`
      : `In the 5-Year Devil's Deal, you walked away from reclaiming ${finalCut.label} to keep your 5 years. No matter how tempting the upgrade, time is the one currency you refuse to discount.`;
  const driveMap: Record<string, string> = {
    escape: "escaping quiet exhaustion and buying mental breathing room",
    floor: "locking down safety before allowing yourself to relax",
    autonomy: "protecting total control over your calendar and choices",
    people: "making sure real connection never gets sacrificed for status",
  };

  const shareQuote = `Out of 10 life cards, I cut ${firstCut.label} first, ${yearsChoice === "sell_years" ? "paid 5 years to win back " + finalCut.label : "refused to sell 5 years"}, and kept ${survivor.label}.`;

  const sections: TradeoffSnapshot["sections"] = [
    {
      id: "survivor_anchor",
      title: `Your Last Standing Priority: ${survivor.label}`,
      access: "free",
      tag: survivorInfo.badge,
      hook: survivorInfo.oneLiner,
      body: [
        survivorInfo.keptWhy,
        `Out of 10 major life upgrades and 9 consecutive cuts, ${survivor.label} beat ${finalCut.label} in the final 1v1.`,
      ],
    },
    {
      id: "deal_verdict",
      title: "Your Devil's Deal Verdict",
      access: "free",
      tag: yearsChoice === "sell_years" ? "HIGH-STAKES TRADER" : "TIME PROTECTOR",
      hook:
        yearsChoice === "sell_years"
          ? `You traded 5 years off your life to reclaim ${finalCut.label}.`
          : `You walked away from reclaiming ${finalCut.label} to protect 5 years.`,
      body: [yearsNote],
    },
    {
      id: "hidden_paradox",
      title: `Your core tension: ${survivor.label} vs. ${finalCut.label}`,
      access: "basic",
      tag: "FINAL 1V1 CONTRADICTION",
      hook: `You carried ${finalCut.label} past 8 cards, then cut it on the final screen to save ${survivor.label}.`,
      peek: `Paired with your 2-for-1 trade call and cutting ${firstCut.label} first, this exposes the bargain you're making between...`,
      body: [
        swapNote,
        `The card you cut at #9 (${finalCut.label}) is the desire you keep telling yourself you will "get to later" once ${survivor.label.toLowerCase()} feels fully locked down.`,
        firstCutInfo.cutEarlyMeaning,
        finalCutInfo.cutEarlyMeaning,
      ],
    },
    {
      id: "decision_blindspot",
      title: "The hidden blind spot in money, work & love",
      access: "basic",
      tag: "HONEST MIRROR",
      hook: `Your honest driver behind all 9 cuts was ${driveMap[driveChoice] ?? driveMap.autonomy}.`,
      peek: `Under stress, ${survivorInfo.archetypeName} types tend to double down on...`,
      body: [
        survivorInfo.blindSpot,
        `Watch your earliest cuts (${submission.cuts.slice(0, 2).map((id) => byId.get(id)?.label).filter(Boolean).join(" & ")}): those are the exact areas you underestimate until friction or burnout forces a reset.`,
      ],
    },
    {
      id: "priority_reset",
      title: "Your 12-Month Priority Reset Rules",
      access: "full",
      tag: "COMPLETE EDITION",
      hook: `3 direct rules built for ${survivorInfo.archetypeName}.`,
      peek: `Concrete monthly guardrails so your actual week matches what survived all 9 cuts...`,
      body: [`Apply these three operating rules over the next 12 months:`],
      bullets: survivorInfo.resetRules,
    },
    {
      id: "ledger",
      title: "Your Complete 10-Card Decision Ledger",
      access: "full",
      tag: "SAVED RECORD",
      hook: `Every cut and all 3 counter-attacks saved permanently to this page.`,
      peek: `From Cut #1 (${firstCut.label}) to your Final 1v1 winner (${survivor.label})...`,
      body: timeline.map((item) => `${item.roundLabel}: ${item.label}`),
    },
  ];

  return {
    version: TRADEOFF_VERSION,
    quizId: quiz.id,
    quizTitle: quiz.title,
    theme: quiz.theme,
    submission,
    archetype: {
      key: survivorInfo.archetypeKey,
      name: survivorInfo.archetypeName,
      badge: survivorInfo.badge,
      oneLiner: survivorInfo.oneLiner,
    },
    survivor: { id: survivor.id, label: survivor.label, image: survivor.image, sublabel: survivor.sublabel },
    highlights: [
      { label: "Kept Forever", value: survivor.label },
      { label: "1st Cut", value: firstCut.label },
      { label: "5-Year Deal", value: yearsChoice === "sell_years" ? "Paid 5 Yrs" : "Walked Away" },
    ],
    timeline,
    shareQuote,
    sections,
  };
}

export function buildTradeoffSnapshot(quiz: PublicTradeoffQuiz, submission: TradeoffSubmission): TradeoffSnapshot {
  if (quiz.id === LOVE_ELIMINATION_ID) return buildLoveSnapshot(quiz, submission);
  if (quiz.id === LIFE_ELIMINATION_ID) return buildLifeSnapshot(quiz, submission);
  return buildLoveSnapshot(quiz, submission);
}

function allowedAccess(required: TradeoffAccess, current: TradeoffAccess): boolean {
  if (required === "free") return true;
  if (required === "basic") return current === "basic" || current === "full";
  return current === "full";
}

export function projectTradeoffReading(snapshot: TradeoffSnapshot, access: TradeoffAccess): PublicTradeoffReading {
  return {
    version: snapshot.version,
    quizId: snapshot.quizId,
    quizTitle: snapshot.quizTitle,
    theme: snapshot.theme,
    access,
    archetype: snapshot.archetype,
    survivor: snapshot.survivor,
    highlights: snapshot.highlights,
    timeline: snapshot.timeline,
    shareQuote: snapshot.shareQuote,
    sections: snapshot.sections.map((section) => {
      const unlocked = allowedAccess(section.access, access);
      if (unlocked) {
        return {
          id: section.id,
          title: section.title,
          access: section.access,
          locked: false,
          tag: section.tag,
          hook: section.hook,
          body: section.body,
          ...(section.bullets ? { bullets: section.bullets } : {}),
        };
      }
      return {
        id: section.id,
        title: section.title,
        access: section.access,
        locked: true,
        tag: section.tag,
        hook: section.hook,
        peek: section.peek,
      };
    }),
  };
}
