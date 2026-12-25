export type TradeoffPlanId = "basic" | "full";
export type TradeoffAccess = "free" | TradeoffPlanId;
export type TradeoffEmailGate = "before_result" | "inline_soft";

export type TradeoffCard = {
  id: string;
  label: string;
  sublabel: string;
  image: string;
  trait: string;
  priceTag?: string;
  cutTag: string;
  cutWhisper: string;
  keepWhisper: string;
};

export type CounterAttackOption = {
  id: string;
  label: string;
  detail?: string;
  tag: string;
};

export type CounterAttackConfig = {
  id: string;
  badge: string;
  layout: "photo_swap" | "duel" | "cards";
  headline: string;
  subtext?: string;
  options: CounterAttackOption[];
};

export type TradeoffPlan = {
  id: TradeoffPlanId;
  name: string;
  cents: number;
  blurb: string;
  badge?: string;
  bullets: string[];
};

export type PublicTradeoffQuiz = {
  id: string;
  title: string;
  shortName: string;
  category: string;
  theme: "love" | "life" | "attachment";
  durationLabel: string;
  tagline: string;
  emailGate: TradeoffEmailGate;
  cutHeadline: string;
  challengerHeadline: string;
  narrowHeadline: string;
  finalHeadline: string;
  stampLabel?: string;
  winnerBadge?: string;
  finalEyebrow?: string;
  cutPromptHint?: string;
  finalPromptHint?: string;
  swapKeptLabel?: string;
  cards: TradeoffCard[];
  counterAttacks: CounterAttackConfig[];
  plans: Record<TradeoffPlanId, TradeoffPlan>;
};

export type TradeoffSubmission = {
  quizId: string;
  cuts: string[];
  counterChoices: Record<string, string>;
};

export type TradeoffTimelineEntry = {
  cardId: string;
  label: string;
  image: string;
  status: "kept" | "dropped";
  roundLabel: string;
  order: number;
};

export type TradeoffSection = {
  id: string;
  title: string;
  access: TradeoffAccess;
  locked: boolean;
  tag?: string;
  hook: string;
  peek?: string;
  body?: string[];
  bullets?: string[];
};

export type PublicTradeoffReading = {
  version: number;
  quizId: string;
  quizTitle: string;
  theme: "love" | "life" | "attachment";
  access: TradeoffAccess;
  archetype: {
    key: string;
    name: string;
    badge: string;
    oneLiner: string;
  };
  survivor: {
    id: string;
    label: string;
    image: string;
    sublabel: string;
  };
  highlights: Array<{ label: string; value: string }>;
  timeline: TradeoffTimelineEntry[];
  shareQuote: string;
  sections: TradeoffSection[];
};

export type TradeoffSnapshot = {
  version: number;
  quizId: string;
  quizTitle: string;
  theme: "love" | "life" | "attachment";
  submission: TradeoffSubmission;
  archetype: PublicTradeoffReading["archetype"];
  survivor: PublicTradeoffReading["survivor"];
  highlights: PublicTradeoffReading["highlights"];
  timeline: TradeoffTimelineEntry[];
  shareQuote: string;
  sections: Array<Omit<TradeoffSection, "locked"> & { body: string[]; bullets?: string[] }>;
};

export type ArenaStepState = {
  slots: TradeoffCard[];
  queue: TradeoffCard[];
  stepIndex: number;
  totalSteps: number;
  isFinalDuel: boolean;
  justEnteredId: string | null;
};

export type TradeoffCrowdStats = {
  totalPlays: number;
  keptLaterPct: Record<string, number>;
};

/**
 * Pure deterministic replay of the 4-card Challenger Elimination table.
 * Supports any deck size (e.g. 10 cards = 9 cuts). Always keeps at most 4 cards
 * on screen: cuts 1..(N-4) deal the next challenger directly into the emptied slot,
 * then shrinks 4 -> 3 -> 2 (Final 1v1) -> 1 (Survivor).
 */
export function replayArena(cards: TradeoffCard[], cuts: string[]): {
  ok: boolean;
  error?: string;
  state: ArenaStepState;
  survivor: TradeoffCard | null;
  betrayedOriginalForChallenger: boolean;
} {
  const totalSteps = Math.max(1, cards.length - 1);
  const initialIds = new Set(cards.slice(0, 4).map((c) => c.id));
  const slots = cards.slice(0, 4);
  const queue = cards.slice(4);
  let justEnteredId: string | null = null;
  let betrayedOriginalForChallenger = false;

  for (let i = 0; i < cuts.length; i += 1) {
    const cutId = cuts[i];
    const slotIdx = slots.findIndex((c) => c.id === cutId);
    if (slotIdx < 0) {
      return {
        ok: false,
        error: `Card "${cutId}" is not on the table at step ${i + 1}.`,
        state: { slots, queue, stepIndex: i, totalSteps, isFinalDuel: slots.length === 2, justEnteredId },
        survivor: null,
        betrayedOriginalForChallenger,
      };
    }
    const challengerOnTable = slots.some((c) => !initialIds.has(c.id));
    if (challengerOnTable && initialIds.has(cutId)) {
      betrayedOriginalForChallenger = true;
    }
    const nextChallenger = queue.shift();
    if (nextChallenger) {
      slots[slotIdx] = nextChallenger;
      justEnteredId = nextChallenger.id;
    } else {
      slots.splice(slotIdx, 1);
      justEnteredId = null;
    }
  }

  const finished = cuts.length === totalSteps && slots.length === 1;
  return {
    ok: true,
    state: {
      slots,
      queue,
      stepIndex: cuts.length,
      totalSteps,
      isFinalDuel: slots.length === 2 && queue.length === 0,
      justEnteredId,
    },
    survivor: finished ? slots[0] : null,
    betrayedOriginalForChallenger,
  };
}

export function interpolateCounterText(
  template: string,
  vars: { survivor: string; final_cut: string; first_cut: string },
): string {
  return template.replace(/\{\{(survivor|final_cut|first_cut)\}\}/g, (_, key: keyof typeof vars) => vars[key]);
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
