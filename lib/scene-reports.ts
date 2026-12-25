import {
  scoreSceneAnswers,
  type AttachmentStyleKey,
  type PublicSceneQuiz,
  type PublicSceneReading,
  type SceneAccess,
  type SceneChoiceRecord,
  type ScenePlanId,
  type SceneSnapshot,
  type SceneSubmission,
} from "./scene-types";
import { isSceneQuizId, publicSceneQuiz } from "./scene-quizzes";

export const SCENE_VERSION = 1;

export function isScenePlanId(value: unknown): value is ScenePlanId {
  return value === "basic" || value === "full";
}

export function scenePlanForAmount(quizId: string, cents: number): ScenePlanId | null {
  const quiz = publicSceneQuiz(quizId);
  if (!quiz) return null;
  if (cents === quiz.plans.basic.cents) return "basic";
  if (cents === quiz.plans.full.cents) return "full";
  return null;
}

export function parseSceneSubmission(
  quizId: unknown,
  rawAnswers: unknown,
  rawDuelWinner: unknown,
): { ok: true; value: SceneSubmission; quiz: PublicSceneQuiz } | { ok: false; error: string } {
  if (typeof quizId !== "string" || !isSceneQuizId(quizId)) {
    return { ok: false, error: "This quiz is unavailable." };
  }
  const quiz = publicSceneQuiz(quizId)!;
  if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
    return { ok: false, error: "Please complete all 6 scenes first." };
  }
  const raw = rawAnswers as Record<string, unknown>;
  const answers: Record<string, string> = {};
  for (const scene of quiz.scenes) {
    const val = raw[scene.id];
    if (typeof val !== "string" || !scene.options.some((opt) => opt.id === val)) {
      return { ok: false, error: "Please answer all 6 scenes first." };
    }
    answers[scene.id] = val;
  }
  const { topTwo } = scoreSceneAnswers(quiz, answers);
  const duelWinner =
    rawDuelWinner === topTwo[0] ? topTwo[0] : rawDuelWinner === topTwo[1] ? topTwo[1] : null;
  if (!duelWinner) {
    return { ok: false, error: "Please complete the final 1v1 instinct check." };
  }
  return { ok: true, value: { quizId, answers, duelWinner }, quiz };
}

const STYLE_LABELS: Record<AttachmentStyleKey, string> = {
  avoidant: "Avoidant",
  anxious: "Anxious",
  fearful: "Fearful-Avoidant",
  secure: "Secure",
};

const STYLE_CONTENT: Record<
  AttachmentStyleKey,
  {
    name: string;
    badge: string;
    oneLiner: string;
    heroImage: string;
    freeSummary: string;
    trapDeepDive: string;
    partnerDynamics: string;
    growthPlan: string[];
    scripts: string[];
  }
> = {
  avoidant: {
    name: "Dismissive-Avoidant Tendency",
    badge: "AUTONOMY-FIRST DEFENDER",
    oneLiner: "When closeness speeds up or expectations stack, your nervous system reaches for air before words even form.",
    heroImage: "/cards/attach-space.webp",
    freeSummary:
      "Across your 6 scenes, you consistently protected emotional independence whenever pacing, conflict, or intensity rose. You aren't incapable of deep care — you simply regulate best alone and feel flooded when someone pushes for instant closeness.",
    trapDeepDive:
      "The classic Avoidant deactivation trap kicks in right when a good relationship starts getting real: minor habits suddenly irritate you, texting feels like a chore, and solo freedom starts looking far brighter than staying. Naming overwhelm out loud early stops that quiet fade.",
    partnerDynamics:
      "You thrive with partners who have rich lives of their own and speak plainly without guilt-tripping. High-urgency pursuers accidentally trip your exit reflex, making you pull back even from someone you genuinely liked.",
    growthPlan: [
      "Give a return time whenever you need space ('Need tonight to recharge — calling you tomorrow at 7').",
      "Notice flaw-finding right after a warm weekend: pause 48 hours before deciding attraction is gone.",
      "Share one small honest feeling per week before frustration builds into silent detachment.",
    ],
    scripts: [
      "Asking for space safely: 'I'm really into you and my social battery is just wiped tonight — let me recharge and text you tomorrow.'",
      "Slowing fast pacing: 'I enjoy seeing you a lot, and I open up way better when we build gradually instead of rushing every day.'",
      "During conflict: 'I care about fixing this and I'm starting to shut down — give me 30 minutes to think straight and come back.'",
      "Protecting solo weekends: 'Saturday together sounds great; I keep Sunday mornings to myself so I can show up fully rested.'",
      "After going quiet: 'I noticed myself pulling back after yesterday's talk — I'm not bailing, I just needed time to process.'",
      "Handling emotional intensity: 'I hear how stressed today was. Do you want me to just listen right now or help solve it?'",
      "Stopping silent fade: 'I'd rather be direct than pull hot and cold — here's honestly where my head is right now.'",
      "Setting texting cadence: 'Work gets chaotic so I'm slow on texts during the day, let's catch up properly tonight.'",
      "Naming vulnerability: 'Opening up isn't my default, so telling you this is actually a big deal for me.'",
      "Reassuring without losing air: 'Needing a quiet evening never means I stopped caring about you.'",
      "Checking compatibility early: 'How much solo time vs together time feels healthy to you in a normal week?'",
      "Clean respectful exit: 'You're great, and I can tell we're looking for different paces right now.'",
    ],
  },
  anxious: {
    name: "Anxious-Preoccupied Tendency",
    badge: "CONNECTION-FIRST TRACKER",
    oneLiner: "Your radar detects tiny shifts in tone or reply speed instantly — uncertainty drains you far faster than hard truth.",
    heroImage: "/cards/attach-read.webp",
    freeSummary:
      "Your 6 scene choices show high attunement to warmth, repair, and consistency. Silence or mixed signals immediately pull your focus because disconnection feels urgent — you'd rather talk through a mess tonight than sit alone guessing.",
    trapDeepDive:
      "The Anxious–Avoidant trap happens because intermittent warmth feels like electric chemistry while calm consistency feels unfamiliar. Over-explaining or chasing during someone's pullback drains your dignity and pushes avoidants further away.",
    partnerDynamics:
      "You settle effortlessly with partners who follow through, send quick heads-ups when busy, and repair quickly after friction. Hot-and-cold daters keep your nervous system stuck on high alert.",
    growthPlan: [
      "Use the 2-hour Notes pause: draft your reassurance text in Notes, breathe, then send one direct sentence.",
      "Judge consistency over 30 days, not week-one intensity.",
      "Keep two weekly plans that never move regardless of who you're dating.",
    ],
    scripts: [
      "Naming slow replies calmly: 'Hey, noticed things felt quieter this week — is work packed or is something on your mind?'",
      "Asking where you stand: 'I really like spending time with you and I prefer clarity over guessing — how are you feeling about us?'",
      "During a space break: 'Totally get needing room to cool off — just let me know roughly when you're free to talk.'",
      "Declining mixed signals: 'I enjoy you, and I only invest when effort feels steady on both sides.'",
      "Requesting a quick heads-up: 'A fast text when your week gets slammed helps me relax a ton.'",
      "Preventing double-texting: 'No rush on replying today — hope work goes smoothly!'",
      "Checking hurt directly: 'That joke stung a bit more than I let on — wanted to mention it directly instead of stewing.'",
      "Repairing after tension: 'We don't have to fix everything tonight, just want to know we're still good.'",
      "Holding your own plans: 'Thursday works great for me — I've already got dinner with friends Wednesday.'",
      "Testing follow-through: 'Sounds fun — text me Thursday afternoon with the place once you pick it.'",
      "Calling out hot-and-cold: 'Last weekend felt super warm and this week felt distant — what shifted?'",
      "Walking away with calm: 'I'm looking for consistent mutual effort, so I'm going to step back here.'",
    ],
  },
  fearful: {
    name: "Fearful-Avoidant Push-Pull",
    badge: "CLOSE YET ARMORED",
    oneLiner: "You want genuine depth — yet the exact moment someone gets close enough to matter, your guard snaps up.",
    heroImage: "/cards/scene-3c-doorknob.webp",
    freeSummary:
      "Across your scenes, you balanced two strong pulls at once: noticing distance sharply while also bracing or masking hurt behind a cool exterior. You protect yourself by keeping one hand near the exit whenever stakes rise.",
    trapDeepDive:
      "The Push-Pull loop swings between wanting full honesty and fearing exposure. When someone is distant, you feel the sting; when someone is warm and steady, you brace for the catch — sometimes pulling away first just to stay in control of the ending.",
    partnerDynamics:
      "Patient, transparent partners who don't take brief guarded moments personally help your nervous system unwind. Unpredictable or hot-and-cold daters trigger both your fear of abandonment and your urge to flee.",
    growthPlan: [
      "Catch the 'cool mask' moment: when you say 'it's fine' while stung, follow up within 24 hours with one real sentence.",
      "Separate present facts from old endings before pre-emptively closing the door.",
      "Let trust build in small repeatable layers instead of all-or-nothing leaps.",
    ],
    scripts: [
      "Dropping the mask safely: 'I tend to act unfazed when something actually stings — trying to just say it directly to you.'",
      "Naming push-pull honestly: 'Part of me really likes how close we're getting and part of me gets nervous — I'm not pulling away.'",
      "Pausing pre-emptive exit: 'When I feel hurt my instinct is to shut the door fast, so give me 20 minutes to breathe first.'",
      "Addressing mixed signals: 'Inconsistency makes my walls go up fast — plain honesty always lands better with me.'",
      "Letting steady warmth in: 'Someone being this consistent is honestly new for me, so if I pause, it's a good surprise.'",
      "Repairing icy tone: 'I went cold earlier because I felt caught off guard, not because I stopped caring.'",
      "Checking assumptions: 'Before I make up a story in my head, are you just stressed this week or is something off between us?'",
      "Setting clear pace: 'I open up step by step — steady weekly actions build trust way faster for me than big speeches.'",
      "Sharing small vulnerability: 'Honestly, that mattered a lot more to me than I sounded on text.'",
      "Protecting boundaries calmly: 'I like you, and I need us to talk directly instead of leaving things vague.'",
      "Filtering grey zones: 'I've learned half-in situations drain me fast — I'm stepping back unless we both want clarity.'",
      "Building weekly safety: 'Knowing we'll call things out plainly makes it ten times easier for me to stay open.'",
    ],
  },
  secure: {
    name: "Grounded Secure Pattern",
    badge: "STEADY & DIRECT",
    oneLiner: "You can welcome closeness and respect solo space alike — what matters most is plain honesty and steady follow-through.",
    heroImage: "/cards/scene-3d-beachwalk.webp",
    freeSummary:
      "Your 6 scene reactions point to balanced regulation: you prefer naming small issues directly over mind-reading, silent treatment, or rushing intensity. You trust yourself both to connect deeply and to keep your own grounding.",
    trapDeepDive:
      "Even steady daters have one quiet blind spot: giving inconsistent or chronic-avoidant partners extra runway because you assume they communicate as directly as you do. Watching patterns across 4–6 weeks saves months.",
    partnerDynamics:
      "You flourish with emotionally available partners who match your clarity. Your calm energy can briefly soothe anxious or avoidant partners, as long as you don't slip into carrying the whole relationship's emotional labor alone.",
    growthPlan: [
      "Keep matching effort rather than over-functioning when someone goes hot and cold.",
      "State expectations warmly within the first month instead of assuming alignment.",
      "Protect the routines that keep you grounded outside romance.",
    ],
    scripts: [
      "Direct check-in: 'Feels like our rhythm slowed down this week — everything okay on your end?'",
      "Warm boundary: 'I love spending Saturday with you, and I'm keeping Sunday morning to reset on my own.'",
      "Repair without drama: 'That comment didn't land great earlier — can we clear it up quickly?'",
      "Holding action over words: 'I appreciate hearing that — I pay most attention to how we show up week to week.'",
      "Supporting an avoidant pause: 'Take tonight to recharge; text me tomorrow when you're up for talking.'",
      "Supporting an anxious moment: 'Work is crazy until 6 today — I'm not upset, I'll call you right after.'",
      "Checking alignment early: 'I'm genuinely enjoying this and looking for something steady — how does that fit where you're at?'",
      "Declining games: 'I prefer straightforward effort, so let's leave things here if you're on the fence.'",
      "De-escalating arguments: 'Let's pause for 15 minutes and solve the actual issue on the same side.'",
      "Inviting honesty: 'You never need to walk on eggshells — tell me straight if something feels off.'",
      "Protecting energy: 'I care about you, and I'm not comfortable with going days without a word after a fight.'",
      "Clean closure: 'I've really enjoyed meeting you, and I can see we're looking for different things.'",
    ],
  },
};

export function buildSceneSnapshot(quiz: PublicSceneQuiz, submission: SceneSubmission): SceneSnapshot {
  const { counts, topTwo } = scoreSceneAnswers(quiz, submission.answers);
  const adjusted: Record<AttachmentStyleKey, number> = { ...counts };
  adjusted[submission.duelWinner] += 2;

  const primaryStyle = submission.duelWinner;
  const secondaryStyle = topTwo[0] === primaryStyle ? topTwo[1] : topTwo[0];
  const totalPoints = Object.values(adjusted).reduce((sum, n) => sum + n, 0) || 1;
  const spectrum = (["avoidant", "anxious", "fearful", "secure"] as AttachmentStyleKey[])
    .map((key) => ({
      key,
      label: STYLE_LABELS[key],
      pct: Math.round((adjusted[key] / totalPoints) * 100),
    }))
    .sort((a, b) => b.pct - a.pct);

  const choices: SceneChoiceRecord[] = quiz.scenes.map((scene) => {
    const opt = scene.options.find((o) => o.id === submission.answers[scene.id]) ?? scene.options[0];
    return {
      sceneId: scene.id,
      chapter: scene.chapter,
      prompt: scene.prompt,
      optionId: opt.id,
      letter: opt.letter,
      label: opt.label,
      image: opt.image,
      style: opt.style,
    };
  });

  const info = STYLE_CONTENT[primaryStyle];
  const secondaryInfo = STYLE_CONTENT[secondaryStyle];
  const avoidantScene = choices.find((c) => c.sceneId === "s5") ?? choices[0];

  const shareQuote = `Across 6 relationship scenes, my gut instinct landed on ${info.name} (with a ${STYLE_LABELS[secondaryStyle]} undercurrent).`;

  const sections: SceneSnapshot["sections"] = [
    {
      id: "core_style",
      title: `Your Primary Pattern: ${info.name}`,
      access: "free",
      tag: info.badge,
      hook: info.oneLiner,
      body: [
        info.freeSummary,
        `In Scene 5 (when someone treats you genuinely well & steady), you chose "${avoidantScene.label}" — a sharp tell of how your nervous system handles calm intimacy.`,
      ],
    },
    {
      id: "secondary_blend",
      title: `Your Secondary Undercurrent: ${STYLE_LABELS[secondaryStyle]}`,
      access: "free",
      tag: "1V1 TRUTH CHECK",
      hook: `Your final 1v1 pitted ${STYLE_LABELS[topTwo[0]]} against ${STYLE_LABELS[topTwo[1]]} — and ${STYLE_LABELS[primaryStyle]} won out.`,
      body: [
        `When everyday stress is low, your ${STYLE_LABELS[secondaryStyle]} side can surface briefly — yet under high relationship stakes, ${info.name} takes the wheel.`,
      ],
    },
    {
      id: "loop_map",
      title: "The Exact Loop That Drains Your Dating Life",
      access: "basic",
      tag: "ATTACHMENT CYCLE",
      hook: `Why the same turning point around week 3–8 keeps repeating even with brand-new people.`,
      peek: `With a ${info.name} lead and ${STYLE_LABELS[secondaryStyle]} backup, your push-pull cycle usually flips right when...`,
      body: [info.trapDeepDive, `Secondary layer (${secondaryInfo.name}): ${secondaryInfo.oneLiner}`],
    },
    {
      id: "partner_fit",
      title: "Who Calms Your System vs. Who Trips Your Alarm",
      access: "basic",
      tag: "PARTNER DYNAMICS",
      hook: `Why chemistry sometimes spikes hardest with the exact partner style that exhausts you.`,
      peek: `Before investing deeper, watch for these two concrete behavioral signals in week 1–3...`,
      body: [info.partnerDynamics],
    },
    {
      id: "scripts",
      title: "12 Copy-Ready Attachment & Boundary Scripts",
      access: "full",
      tag: "COMPLETE PLAYBOOK",
      hook: `Direct, calm sentences built specifically for ${info.name} moments.`,
      peek: `Word-for-word texts for asking for space safely, naming cold shifts, and stopping push-pull spirals...`,
      body: [`Save these 12 concrete lines for the exact scenes that trigger your default reflex:`],
      bullets: info.scripts,
    },
    {
      id: "reset_plan",
      title: "Your 30-Day Steady-Dating Reset",
      access: "full",
      tag: "ACTION PLAN",
      hook: `Three concrete habits that shift your pattern without forcing a fake personality.`,
      peek: `Practice one small adjustment per week across texting, conflict pauses, and pacing...`,
      body: [`Start with these three practical guardrails over the next 30 days:`],
      bullets: info.growthPlan,
    },
  ];

  return {
    kind: "scene",
    version: SCENE_VERSION,
    quizId: quiz.id,
    quizTitle: quiz.title,
    submission,
    primaryStyle,
    secondaryStyle,
    archetype: {
      key: primaryStyle,
      name: info.name,
      badge: info.badge,
      oneLiner: info.oneLiner,
      heroImage: info.heroImage,
    },
    spectrum,
    highlights: [
      { label: "Primary Style", value: STYLE_LABELS[primaryStyle] },
      { label: "Secondary", value: STYLE_LABELS[secondaryStyle] },
      { label: "Steady-Love Tell", value: avoidantScene.label },
    ],
    choices,
    shareQuote,
    sections,
  };
}

function allowedSceneAccess(required: SceneAccess, current: SceneAccess): boolean {
  if (required === "free") return true;
  if (required === "basic") return current === "basic" || current === "full";
  return current === "full";
}

export function projectSceneReading(snapshot: SceneSnapshot, access: SceneAccess): PublicSceneReading {
  return {
    kind: "scene",
    version: snapshot.version,
    quizId: snapshot.quizId,
    quizTitle: snapshot.quizTitle,
    access,
    primaryStyle: snapshot.primaryStyle,
    secondaryStyle: snapshot.secondaryStyle,
    archetype: snapshot.archetype,
    spectrum: snapshot.spectrum,
    highlights: snapshot.highlights,
    choices: snapshot.choices,
    shareQuote: snapshot.shareQuote,
    sections: snapshot.sections.map((section) => {
      const unlocked = allowedSceneAccess(section.access, access);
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
