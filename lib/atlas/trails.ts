import type { Milestone } from "./graph";
import { AtlasError, estimatePath, remainingPath } from "./graph";

/**
 * Trails.
 *
 * A trail is a goal plus the loops and detours that a real learner will actually
 * travel. It is deliberately not a straight line:
 *
 * - `loops` are places everyone comes back to. Saying so in advance stops a
 *   learner from reading a revisit as failure.
 * - `detours` are legitimate branches. Watching dramas for two months is not a
 *   deviation from learning Chinese; it *is* the input phase, with a different
 *   aesthetic.
 * - `shortcut` is the cheaper route, with its cost stated. Hiding it would make
 *   the map a sales pitch.
 *
 * Hours are derived from the graph, never typed in by hand.
 */

export interface TrailLoop {
  /** Milestone where the loop is entered. */
  at: string;
  /** Milestone you return to. */
  backTo: string;
  why: string;
}

export interface TrailDetour {
  id: string;
  title: string;
  why: string;
  /** Milestones this branch adds. May be empty for pure input branches. */
  milestones: string[];
  /** Extra input hours the branch consumes, on top of the graph. */
  inputHours: number;
}

export interface TrailShortcut {
  /** Milestones that can be skipped. */
  skip: string[];
  cost: string;
}

export interface Trail {
  id: string;
  name: string;
  goal: string;
  forWhom: string;
  /** Milestones that define arrival. */
  goals: string[];
  loops: TrailLoop[];
  detours: TrailDetour[];
  shortcut?: TrailShortcut;
}

export const TRAILS: Trail[] = [
  {
    id: "survive",
    name: "Survive a fortnight",
    goal: "Land in China, get fed, get around, and be liked.",
    forWhom: "A trip in three months, and no illusions about fluency.",
    goals: ["speaking.survival", "listening.slow", "script.char-100", "lexicon.500"],
    loops: [
      {
        at: "listening.slow",
        backTo: "sound.tones-isolated",
        why: "Slow audio still sounds like mush at first. Everyone goes back to isolated tones for a week. That is the correct move, not a setback.",
      },
    ],
    detours: [
      {
        id: "menus",
        title: "Menus and signs",
        why: "The highest-return 200 characters for a two-week trip: 菜, 肉, 汤, 辣, 冰, 站, 出口.",
        milestones: ["script.char-600"],
        inputHours: 10,
      },
    ],
    shortcut: {
      skip: ["sound.tones-talkers"],
      cost: "You will be understood in a quiet shop and misunderstood in a noisy one, and you will mispronounce names for years. Acceptable for a holiday; corrosive if you continue.",
    },
  },
  {
    id: "hsk6",
    name: "HSK 6 in a year",
    goal: "Pass the exam, and be able to use the language afterwards.",
    forWhom: "A deadline: a scholarship, a visa, a job requirement.",
    goals: [
      "lexicon.4000",
      "reading.news",
      "listening.news",
      "writing.message",
      "speaking.monologue",
      "grammar.complements",
    ],
    loops: [
      {
        at: "listening.news",
        backTo: "sound.connected-speech",
        why: "Almost everyone who fails HSK 6 listening can read the transcript. The exam is testing how fast you can pick out words in running speech, not vocabulary.",
      },
      {
        at: "writing.message",
        backTo: "grammar.aspect",
        why: "Writing exposes aspect choices that speech lets you bluff. Expect a second pass through aspect at month four.",
      },
    ],
    detours: [
      {
        id: "exam-format",
        title: "Exam format drills",
        why: "A month of past papers is worth more than a month of general study for the score, and worth less for the language. Take it anyway; you have a deadline.",
        milestones: [],
        inputHours: 40,
      },
      {
        id: "cdrama",
        title: "One drama, no subtitles",
        why: "Not efficient. Very effective. Ninety hours of a show you actually like will move listening more than ninety hours of graded drills.",
        milestones: [],
        inputHours: 90,
      },
    ],
    shortcut: {
      skip: ["speaking.monologue"],
      cost: "You pass the exam and cannot hold a conversation. This is the single most common outcome of HSK preparation, and it is avoidable.",
    },
  },
  {
    id: "news",
    name: "Read the news every morning",
    goal: "Open a Chinese news site and read it without a dictionary.",
    forWhom: "Someone whose reason to learn is information, not conversation.",
    goals: ["reading.longform", "listening.news", "culture.chengyu-300"],
    loops: [
      {
        at: "reading.longform",
        backTo: "lexicon.4000",
        why: "Long-form reading stalls at exactly 4,000 words. The 3,000 words above that are invisible to textbooks and obvious in editorials.",
      },
      {
        at: "listening.news",
        backTo: "listening.dialogue",
        why: "Broadcast is fast but clean. If it fails, spend two weeks on unscripted dialogue, then come back and it will feel slow.",
      },
    ],
    detours: [
      {
        id: "opinion",
        title: "Opinion columns and 社论",
        why: "The register of argument, which is also the register of exams and meetings. Dense in chengyu, so it doubles as idiom practice.",
        milestones: ["culture.chengyu-50"],
        inputHours: 60,
      },
      {
        id: "history",
        title: "Modern history",
        why: "News is allusive. Two weeks of twentieth-century history turns opaque references into sentences you can read.",
        milestones: [],
        inputHours: 30,
      },
    ],
    shortcut: {
      skip: ["culture.chengyu-300"],
      cost: "You read the facts and miss the argument. Editorials will feel like they change subject randomly.",
    },
  },
  {
    id: "family",
    name: "Talk to my partner's family",
    goal: "Hold a real conversation at dinner, and be trusted.",
    forWhom: "A relationship, a move, or a family that speaks Chinese at the table.",
    goals: ["speaking.transactional", "listening.dialogue", "culture.chengyu-50"],
    loops: [
      {
        at: "speaking.transactional",
        backTo: "listening.dialogue",
        why: "Conversation breakdowns are comprehension failures far more often than production failures. Everyone blames their speaking; the fix is usually ears.",
      },
    ],
    detours: [
      {
        id: "dialect",
        title: "The family's dialect",
        why: "If they speak Cantonese, Hokkien or Sichuanese at home, Mandarin alone will get you 60% of the dinner. The dialect is a genuine branch, not a distraction.",
        milestones: ["listening.accented"],
        inputHours: 80,
      },
      {
        id: "etiquette",
        title: "Kinship terms and table manners",
        why: "The vocabulary of family is a closed set of about 60 words, and getting them wrong is socially louder than any grammar error.",
        milestones: [],
        inputHours: 15,
      },
    ],
    shortcut: {
      skip: ["culture.chengyu-50"],
      cost: "You will follow the words and miss the jokes. At a dinner table that is the difference between tolerated and included.",
    },
  },
  {
    id: "novels",
    name: "Read a novel for pleasure",
    goal: "Read a contemporary Chinese novel because you want to, not because it is practice.",
    forWhom: "Someone who already reads for pleasure in their first language.",
    goals: ["reading.literature"],
    loops: [
      {
        at: "reading.literature",
        backTo: "lexicon.9000",
        why: "The first fifty pages of any novel are brutal and the rest are easy. Most people quit in the brutal part. Push to page fifty.",
      },
      {
        at: "reading.longform",
        backTo: "reading.news",
        why: "If long-form essays feel like a wall, news is the intermediate step. It is short, formulaic, and forgiving.",
      },
    ],
    detours: [
      {
        id: "genre",
        title: "Genre first",
        why: "Wuxia and science fiction have small, repetitive vocabularies and strong plots. 金庸 is easier to finish than 余华.",
        milestones: [],
        inputHours: 200,
      },
      {
        id: "audiobook",
        title: "Audiobook alongside",
        why: "Reading while listening fixes pronunciation of characters you have only ever read, which is the classic self-taught gap.",
        milestones: [],
        inputHours: 100,
      },
    ],
    shortcut: {
      skip: ["reading.longform"],
      cost: "Jumping from news to novels works for plot-driven genre fiction and fails badly for literary fiction, where the difficulty is texture rather than plot.",
    },
  },
  {
    id: "classics",
    name: "Read the classics",
    goal: "Read 红楼梦 and the Tang poets with commentary, and get the jokes.",
    forWhom: "The destination: native-level access to the whole tradition.",
    goals: ["reading.classical", "culture.novels", "culture.poetry", "lexicon.20000"],
    loops: [
      {
        at: "reading.classical",
        backTo: "grammar.formal",
        why: "Classical Chinese is a different grammar. Reading it with modern intuitions produces confident, wrong translations. Go back to the formal register and its small linking words.",
      },
      {
        at: "culture.novels",
        backTo: "culture.chengyu-300",
        why: "The novels run on allusion. Without the idiom pool, the plot reads as non sequitur.",
      },
      {
        at: "lexicon.20000",
        backTo: "reading.literature",
        why: "The last 10,000 words cannot be listed, only read. Expect to loop through literature several times at increasing depth.",
      },
    ],
    detours: [
      {
        id: "poetry-first",
        title: "Poetry before prose",
        why: "Poems are short, so a single session completes something. That matters for morale over a multi-year trail.",
        milestones: ["culture.poetry"],
        inputHours: 120,
      },
      {
        id: "commentary",
        title: "Read with a commentary tradition",
        why: "The commentaries are themselves a genre and are how natives learn the classics. They are also a bridge back to modern prose.",
        milestones: [],
        inputHours: 300,
      },
    ],
    shortcut: {
      skip: ["culture.poetry"],
      cost: "You can read the novels and cannot read the poems, which is like reading English novels and being unable to read Shakespeare. Defensible; just know what you skipped.",
    },
  },
  {
    id: "writer",
    name: "Write like an educated adult",
    goal: "Produce prose a native reader calls good rather than correct.",
    forWhom: "Someone whose work or ambition involves writing in Chinese.",
    goals: ["writing.literary"],
    loops: [
      {
        at: "writing.essay",
        backTo: "reading.longform",
        why: "You cannot write a register you have not read. Every writing block in this atlas is downstream of reading, and the loop is the point.",
      },
    ],
    detours: [
      {
        id: "translation",
        title: "Translate into Chinese",
        why: "Translation forces you to notice what your Chinese cannot yet do. Painful, diagnostic, and the fastest way to find the gap.",
        milestones: [],
        inputHours: 80,
      },
      {
        id: "calligraphy",
        title: "Calligraphy",
        why: "Slow, beautiful, and it fixes stroke order permanently. Marginal for typing-based goals, excellent for retention of form.",
        milestones: ["script.write-300"],
        inputHours: 60,
      },
    ],
    shortcut: {
      skip: ["grammar.formal"],
      cost: "You write correct modern prose and no literary register at all. Quotations get copied rather than composed, which native readers notice immediately.",
    },
  },
];

export interface TrailPlan {
  trail: Trail;
  waypoints: string[];
  focusedHours: number;
  inputHours: number;
  /** Hours added by the detours the learner chooses. */
  detourHours: number;
  totalHours: number;
  /** Milestone titles in order, for display. */
  steps: Array<{ id: string; title: string; hours: number; tier: number }>;
}

/**
 * Compose a trail for a learner.
 *
 * `detours` is the list of detour ids the learner has opted into. The default is
 * none, because a plan that silently adds 300 hours is not a plan.
 */
export function composeTrail(
  milestones: Milestone[],
  trail: Trail,
  passed: ReadonlySet<string> = new Set(),
  detours: string[] = [],
): TrailPlan {
  const estimate = estimatePath(milestones, trail.goals, passed);
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));

  let detourHours = 0;
  const detourMilestones: string[] = [];
  for (const detourId of detours) {
    const detour = trail.detours.find((entry) => entry.id === detourId);
    if (!detour) throw new AtlasError(`Unknown detour ${detourId} on trail ${trail.id}`);
    detourHours += detour.inputHours;
    detourMilestones.push(...detour.milestones);
  }

  const extra = detourMilestones.length
    ? estimatePath(milestones, detourMilestones, passed)
    : { focusedHours: 0, inputHours: 0, waypoints: [] as string[], totalHours: 0, notes: [] };

  const allWaypoints = [
    ...estimate.waypoints,
    ...extra.waypoints.filter((id) => !estimate.waypoints.includes(id)),
  ];

  return {
    trail,
    waypoints: allWaypoints,
    focusedHours: estimate.focusedHours + extra.focusedHours,
    inputHours: estimate.inputHours + extra.inputHours,
    detourHours,
    totalHours: estimate.totalHours + extra.totalHours + detourHours,
    steps: allWaypoints.map((id) => {
      const milestone = byId.get(id)!;
      return { id, title: milestone.title, hours: milestone.hours + milestone.inputHours, tier: milestone.tier };
    }),
  };
}

/** Validate that every id referenced by a trail exists in the atlas. */
export function validateTrails(milestones: Milestone[], trails: Trail[] = TRAILS): void {
  const known = new Set(milestones.map((milestone) => milestone.id));
  for (const trail of trails) {
    for (const goal of trail.goals) {
      if (!known.has(goal)) throw new AtlasError(`Trail ${trail.id} targets unknown ${goal}`);
    }
    for (const loop of trail.loops) {
      if (!known.has(loop.at) || !known.has(loop.backTo)) {
        throw new AtlasError(`Trail ${trail.id} has a loop through unknown milestones`);
      }
      // A loop that is not actually backwards is a lie about the shape.
      const ordered = remainingPath(milestones, trail.goals);
      const at = ordered.indexOf(loop.at);
      const back = ordered.indexOf(loop.backTo);
      if (at >= 0 && back >= 0 && back > at) {
        throw new AtlasError(
          `Trail ${trail.id}: loop ${loop.at} -> ${loop.backTo} points forwards, so it is not a loop`,
        );
      }
    }
    for (const detour of trail.detours) {
      for (const id of detour.milestones) {
        if (!known.has(id)) throw new AtlasError(`Trail ${trail.id} detour ${detour.id} references unknown ${id}`);
      }
    }
    if (trail.shortcut) {
      for (const id of trail.shortcut.skip) {
        if (!known.has(id)) throw new AtlasError(`Trail ${trail.id} shortcut skips unknown ${id}`);
        if (!trail.goals.includes(id) && !remainingPath(milestones, trail.goals).includes(id)) {
          throw new AtlasError(`Trail ${trail.id} skips ${id}, which is not on the trail`);
        }
      }
    }
  }
}

/** The trail with the fewest hours, for the "cheapest real goal" line. */
export function cheapestTrail(milestones: Milestone[]): TrailPlan {
  return TRAILS.map((trail) => composeTrail(milestones, trail)).reduce((best, plan) =>
    plan.totalHours < best.totalHours ? plan : best,
  );
}
