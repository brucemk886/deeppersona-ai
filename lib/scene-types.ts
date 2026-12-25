export type AttachmentStyleKey = "avoidant" | "anxious" | "fearful" | "secure";
export type ScenePlanId = "basic" | "full";
export type SceneAccess = "free" | ScenePlanId;

export type SceneOption = {
  id: string;
  letter: "A" | "B" | "C" | "D";
  label: string;
  sublabel: string;
  image: string;
  style: AttachmentStyleKey;
  reactionTag: string;
  reactionWhisper: string;
};

export type SceneStep = {
  id: string;
  chapter: string;
  prompt: string;
  subtext?: string;
  options: [SceneOption, SceneOption, SceneOption, SceneOption];
};

export type SceneDuelCard = {
  style: AttachmentStyleKey;
  title: string;
  statement: string;
  image: string;
};

export type ScenePlan = {
  id: ScenePlanId;
  name: string;
  cents: number;
  blurb: string;
  badge?: string;
  bullets: string[];
};

export type PublicSceneQuiz = {
  id: string;
  title: string;
  shortName: string;
  category: string;
  durationLabel: string;
  tagline: string;
  emailGate: "before_result" | "inline_soft";
  scenes: SceneStep[];
  duelPrompt: string;
  duelSubtext: string;
  duelCards: Record<AttachmentStyleKey, SceneDuelCard>;
  plans: Record<ScenePlanId, ScenePlan>;
};

export type SceneSubmission = {
  quizId: string;
  answers: Record<string, string>;
  duelWinner: AttachmentStyleKey;
};

export type SceneChoiceRecord = {
  sceneId: string;
  chapter: string;
  prompt: string;
  optionId: string;
  letter: "A" | "B" | "C" | "D";
  label: string;
  image: string;
  style: AttachmentStyleKey;
};

export type SceneSection = {
  id: string;
  title: string;
  access: SceneAccess;
  locked: boolean;
  tag?: string;
  hook: string;
  peek?: string;
  body?: string[];
  bullets?: string[];
};

export type PublicSceneReading = {
  kind: "scene";
  version: number;
  quizId: string;
  quizTitle: string;
  access: SceneAccess;
  primaryStyle: AttachmentStyleKey;
  secondaryStyle: AttachmentStyleKey;
  archetype: {
    key: AttachmentStyleKey;
    name: string;
    badge: string;
    oneLiner: string;
    heroImage: string;
  };
  spectrum: Array<{ key: AttachmentStyleKey; label: string; pct: number }>;
  highlights: Array<{ label: string; value: string }>;
  choices: SceneChoiceRecord[];
  shareQuote: string;
  sections: SceneSection[];
};

export type SceneSnapshot = {
  kind: "scene";
  version: number;
  quizId: string;
  quizTitle: string;
  submission: SceneSubmission;
  primaryStyle: AttachmentStyleKey;
  secondaryStyle: AttachmentStyleKey;
  archetype: PublicSceneReading["archetype"];
  spectrum: PublicSceneReading["spectrum"];
  highlights: PublicSceneReading["highlights"];
  choices: SceneChoiceRecord[];
  shareQuote: string;
  sections: Array<Omit<SceneSection, "locked"> & { body: string[]; bullets?: string[] }>;
};

const STYLE_ORDER: AttachmentStyleKey[] = ["avoidant", "anxious", "fearful", "secure"];

export function scoreSceneAnswers(
  quiz: PublicSceneQuiz,
  answers: Record<string, string>,
): {
  counts: Record<AttachmentStyleKey, number>;
  topTwo: [AttachmentStyleKey, AttachmentStyleKey];
} {
  const counts: Record<AttachmentStyleKey, number> = {
    avoidant: 0,
    anxious: 0,
    fearful: 0,
    secure: 0,
  };
  for (const scene of quiz.scenes) {
    const picked = answers[scene.id];
    const opt = scene.options.find((o) => o.id === picked);
    if (opt) counts[opt.style] += 1;
  }
  const ranked = [...STYLE_ORDER].sort((a, b) => {
    if (counts[b] !== counts[a]) return counts[b] - counts[a];
    return STYLE_ORDER.indexOf(a) - STYLE_ORDER.indexOf(b);
  });
  return { counts, topTwo: [ranked[0], ranked[1]] };
}
