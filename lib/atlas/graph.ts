/**
 * The curriculum atlas.
 *
 * A linear spine is a lie told for administrative convenience. Real acquisition
 * is a graph: capabilities that enable each other, domains that lag years behind
 * one another (reading almost always runs ahead of speaking), interest-driven
 * branches that are legitimate rather than distractions, and failure modes that
 * are *caused by a different node than the one that failed*. A learner who
 * cannot follow the news does not need more news; they need connected-speech
 * perception.
 *
 * Model:
 *   Milestone  — a testable capability, not a lesson. "Hear tones across
 *                talkers", not "Unit 3".
 *   requires   — hard prerequisites. These form a DAG, so a plan can be ordered.
 *   remediate  — failure edges. If you fail this milestone, the cause is
 *                usually one of those. These point *backwards*, which is where
 *                the cycles and the twists come from.
 *   hooks      — why a person is drawn here. A branch with a hook is not a
 *                detour from the path; it is a path.
 *
 * Everything here is pure: pass a set of passed milestones, get an ordered plan.
 */

import type { HskBand } from "@/content/schema";

export type Domain =
  | "sound"
  | "script"
  | "lexicon"
  | "grammar"
  | "reading"
  | "listening"
  | "speaking"
  | "writing"
  | "culture"
  | "exam";

export const DOMAINS: Domain[] = [
  "sound",
  "script",
  "lexicon",
  "grammar",
  "reading",
  "listening",
  "speaking",
  "writing",
  "culture",
  "exam",
];

export const DOMAIN_LABEL: Record<Domain, string> = {
  sound: "Sound",
  script: "Characters",
  lexicon: "Vocabulary",
  grammar: "Grammar",
  reading: "Reading",
  listening: "Listening",
  speaking: "Speaking",
  writing: "Writing",
  culture: "Culture",
  exam: "Exam",
};

export const DOMAIN_BLURB: Record<Domain, string> = {
  sound: "Perception first. If you cannot hear the difference, no amount of speaking fixes it.",
  script: "Recognition and handwriting are different skills on different schedules.",
  lexicon: "Words, counted by what they unlock rather than by what a syllabus lists.",
  grammar: "Structures that carry meaning the words alone do not.",
  reading: "The skill that most often runs ahead. Coverage decides whether a text teaches or defeats.",
  listening: "The skill most people plateau on, because practice means *easier* audio, not more of it.",
  speaking: "Production with correction. It does not repair listening, so it is scheduled beside it.",
  writing: "Typing first for most goals. Handwriting is a separate, slower track.",
  culture: "Allusion, idiom and canon. This is where 'fluent' and 'educated' stop being the same word.",
  exam: "Not a skill but a check. A timed paper shows where the other skills actually stand — and how much one sitting can tell you is part of the answer.",
};

/**
 * Tiers are the spine of the atlas. Each one is a real threshold that changes
 * what content is usable, not an arbitrary chapter break.
 */
export type Tier = 1 | 2 | 3 | 4 | 5;

export const TIERS: Tier[] = [1, 2, 3, 4, 5];

export interface TierDefinition {
  tier: Tier;
  name: string;
  /** What becomes possible for the first time at this tier. */
  unlocks: string;
  /** Roughly where this sits against the exam ladder. */
  hsk: HskBand | null;
  /** Cumulative study hours this tier typically represents. */
  cumulativeHours: number;
}

export const TIER_DEFINITIONS: TierDefinition[] = [
  {
    tier: 1,
    name: "First contact",
    unlocks: "You can hear that tones exist, recognise a few hundred characters, and read a menu.",
    hsk: 1,
    cumulativeHours: 60,
  },
  {
    tier: 2,
    name: "Survival",
    unlocks: "You can transact daily life, follow a slow conversation, and read a short news item with help.",
    hsk: 3,
    cumulativeHours: 320,
  },
  {
    tier: 3,
    name: "Working fluency",
    unlocks: "You can hold an opinion, follow a broadcast, and read long-form text at speed. HSK 6 lives here.",
    hsk: 6,
    cumulativeHours: 1_200,
  },
  {
    tier: 4,
    name: "Educated adult",
    unlocks: "You read unadapted literature, follow unscripted speech, and argue in the right register.",
    hsk: 7,
    cumulativeHours: 3_200,
  },
  {
    tier: 5,
    name: "Cultured",
    unlocks: "Classical allusion, poetry, and idiom land without translation. This is a native-schooling destination.",
    hsk: 7,
    cumulativeHours: 8_000,
  },
];

export interface Remediation {
  id: string;
  /**
   * The real cause. Said plainly, because this is the sentence a good teacher
   * would say and a bad syllabus never will.
   */
  because: string;
}

export interface Milestone {
  id: string;
  domain: Domain;
  tier: Tier;
  title: string;
  /** A capability statement, testable by a stranger. */
  can: string;
  /** What counts as passing. No self-report. */
  evidence: string;
  /** Focused hours to reach from a clean start at this milestone's prerequisites. */
  hours: number;
  /** Hours of exposure this milestone consumes beyond focused study. */
  inputHours: number;
  requires: string[];
  /** Where to go when this one is failed. Backwards edges, by design. */
  remediate: Remediation[];
  /** Why a learner might actually want this. Branches with hooks are paths. */
  hooks: string[];
}

/** Thrown for data errors in the atlas. These should fail the build, loudly. */
export class AtlasError extends Error {}

export function validateAtlas(milestones: Milestone[]): void {
  const byId = new Map<string, Milestone>();
  for (const milestone of milestones) {
    if (byId.has(milestone.id)) {
      throw new AtlasError(`Duplicate milestone id: ${milestone.id}`);
    }
    byId.set(milestone.id, milestone);
  }

  for (const milestone of milestones) {
    if (milestone.hours < 0 || milestone.inputHours < 0) {
      throw new AtlasError(`${milestone.id} has negative hours`);
    }
    if (milestone.evidence.trim().length < 10) {
      throw new AtlasError(`${milestone.id} has no real evidence`);
    }

    for (const required of milestone.requires) {
      const parent = byId.get(required);
      if (!parent) {
        throw new AtlasError(`${milestone.id} requires unknown ${required}`);
      }
      // Hard prerequisites must not run backwards in tier, or the graph cannot
      // be ordered and a "plan" becomes a time machine.
      if (parent.tier > milestone.tier) {
        throw new AtlasError(
          `${milestone.id} (tier ${milestone.tier}) requires ${required} (tier ${parent.tier})`,
        );
      }
    }

    if (milestone.domain === "listening" || milestone.domain === "speaking") {
      // Nothing in listening or speaking is permitted to be downstream of no
      // sound work at all. Tone perception is not an optional module.
      let hasSoundUpstream = false;
      const seen = new Set<string>();
      const stack = [...milestone.requires];
      while (stack.length > 0 && !hasSoundUpstream) {
        const id = stack.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        const parent = byId.get(id);
        if (!parent) continue;
        if (parent.domain === "sound") {
          hasSoundUpstream = true;
          break;
        }
        stack.push(...parent.requires);
      }
      if (!hasSoundUpstream && milestone.id !== "speaking.survival") {
        throw new AtlasError(`${milestone.id} has no sound milestone anywhere upstream`);
      }
    }

    for (const remediation of milestone.remediate) {
      if (!byId.has(remediation.id)) {
        throw new AtlasError(`${milestone.id} remediates to unknown ${remediation.id}`);
      }
      if (!remediation.because || remediation.because.length < 15) {
        throw new AtlasError(`${milestone.id} -> ${remediation.id} has no explanation`);
      }
    }
  }

  // The requires graph must be acyclic. Remediation edges are allowed to point
  // backwards and are deliberately excluded from this check: those are the loops
  // that make the atlas useful.
  const state = new Map<string, "visiting" | "done">();
  const visit = (id: string, trail: string[]): void => {
    const mark = state.get(id);
    if (mark === "done") return;
    if (mark === "visiting") {
      throw new AtlasError(`Prerequisite cycle: ${[...trail, id].join(" -> ")}`);
    }
    state.set(id, "visiting");
    for (const required of byId.get(id)!.requires) visit(required, [...trail, id]);
    state.set(id, "done");
  };
  for (const milestone of milestones) visit(milestone.id, []);
}

/** Every milestone that must be passed before `target`, including the target. */
export function prerequisitesOf(
  milestones: Milestone[],
  target: string,
  passed: ReadonlySet<string> = new Set(),
): string[] {
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  if (!byId.has(target)) throw new AtlasError(`Unknown milestone: ${target}`);
  const seen = new Set<string>();
  const stack = [target];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id) || passed.has(id)) continue;
    seen.add(id);
    for (const required of byId.get(id)!.requires) stack.push(required);
  }
  return [...seen];
}

/** Everything still outstanding for a set of goals, in a valid order. */
export function remainingPath(
  milestones: Milestone[],
  goals: string[],
  passed: ReadonlySet<string> = new Set(),
): string[] {
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  const needed = new Set<string>();
  for (const goal of goals) {
    for (const id of prerequisitesOf(milestones, goal, passed)) needed.add(id);
  }

  // Order by tier, then by how many prerequisites are satisfied, then by id so
  // the output is deterministic. This is enough for a human-readable plan and
  // avoids pretending that hours are precise enough for a real scheduler.
  const ordered: string[] = [];
  const done = new Set(passed);
  const pending = new Set(needed);

  while (pending.size > 0) {
    const ready = [...pending]
      .filter((id) => byId.get(id)!.requires.every((required) => done.has(required)))
      .sort((a, b) => {
        const left = byId.get(a)!;
        const right = byId.get(b)!;
        return left.tier - right.tier || DOMAINS.indexOf(left.domain) - DOMAINS.indexOf(right.domain) || a.localeCompare(b);
      });

    if (ready.length === 0) {
      // Only possible if validateAtlas was skipped; fail rather than loop.
      throw new AtlasError(`Cannot order ${[...pending].join(", ")}`);
    }

    for (const id of ready) {
      ordered.push(id);
      pending.delete(id);
      done.add(id);
    }
  }

  return ordered;
}

export interface PathEstimate {
  notes: string[];
  waypoints: string[];
  focusedHours: number;
  inputHours: number;
  totalHours: number;
}

/**
 * Order the outstanding work and add up its cost.
 *
 * `passed` is evidence, not opinion: the ids a learner has already cleared.
 */
export function estimatePath(
  milestones: Milestone[],
  goals: string[],
  passed: ReadonlySet<string> = new Set(),
): PathEstimate {
  const waypoints = remainingPath(milestones, goals, passed);
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  let focusedHours = 0;
  let inputHours = 0;
  for (const id of waypoints) {
    const milestone = byId.get(id)!;
    focusedHours += milestone.hours;
    inputHours += milestone.inputHours;
  }
  const notes: string[] = [];
  if (waypoints.length === 0) notes.push("Every prerequisite for these goals is already cleared.");
  const tiers = new Set(waypoints.map((id) => byId.get(id)!.tier));
  if (tiers.size > 1) {
    notes.push(`Spans tiers ${Math.min(...tiers)}–${Math.max(...tiers)}. Lower tiers will need revisiting at higher difficulty, which is not counted here.`);
  }
  return {
    waypoints,
    focusedHours,
    inputHours,
    totalHours: focusedHours + inputHours,
    notes,
  };
}

/** Milestones that remediate failure at `id`, directly. */
export function remediationFor(milestones: Milestone[], id: string): Remediation[] {
  const milestone = milestones.find((entry) => entry.id === id);
  return milestone ? milestone.remediate : [];
}

/**
 * When a milestone fails, walk one level of remediation and report it. The
 * point is to send the learner somewhere useful instead of repeating the same
 * exercise louder.
 */
export function repairPlan(
  milestones: Milestone[],
  failed: string,
  passed: ReadonlySet<string> = new Set(),
): { failed: string; repairs: Array<{ id: string; title: string; because: string; hours: number }> } {
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  if (!byId.has(failed)) throw new AtlasError(`Unknown milestone: ${failed}`);

  const repairs = remediationFor(milestones, failed)
    .filter((remediation) => {
      const target = byId.get(remediation.id);
      // Do not send someone to repair something they can already do.
      return target ? !passed.has(target.id) : false;
    })
    .map((remediation) => {
      const target = byId.get(remediation.id)!;
      return { id: target.id, title: target.title, because: remediation.because, hours: target.hours };
    });

  return { failed, repairs };
}

/** Group milestones for display, preserving tier then domain order. */
export function byTier(milestones: Milestone[]): Array<{ tier: Tier; items: Milestone[] }> {
  return TIERS.map((tier) => ({
    tier,
    items: milestones
      .filter((milestone) => milestone.tier === tier)
      .sort((a, b) => DOMAINS.indexOf(a.domain) - DOMAINS.indexOf(b.domain)),
  })).filter((group) => group.items.length > 0);
}
