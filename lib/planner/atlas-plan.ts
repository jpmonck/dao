/**
 * The atlas planner.
 *
 * `composePlan` walks the HSK spine: review, next unit, tone drill, tutor. This
 * walks the atlas instead. The difference that matters is what happens when
 * something fails. A spine planner can only repeat the failed item; an atlas
 * planner reads the milestone's `remediate` edges and sends the learner to the
 * *cause*, which is usually a different domain entirely.
 *
 * Design rules, all enforced by tests:
 *
 * 1. Never schedule a milestone whose prerequisites are not satisfied. The graph
 *    is the authority, not the day's enthusiasm.
 * 2. Retrieval comes first. Due cards are the only work that loses ground.
 * 3. When there is recent failure evidence, the repair block outranks new
 *    material. Doing more of what just failed is the error this module exists to
 *    prevent.
 * 4. Breadth is deliberate: a second block from a different domain, because
 *    domains advance at different rates and a single-domain day over-trains one
 *    and starves the rest.
 * 5. Every block names the evidence that will clear it. A milestone with no
 *    stated evidence is not a milestone.
 */

import {
  DOMAIN_LABEL,
  remainingPath,
  type Domain,
  type Milestone,
  type Tier,
} from "@/lib/atlas/graph";
import { MILESTONES } from "@/lib/atlas/milestones";

/** Domain priority when two milestones unlock the same amount of work. */
const DOMAIN_PRIORITY: Domain[] = [
  "sound",
  "script",
  "lexicon",
  "listening",
  "speaking",
  "grammar",
  "reading",
  "writing",
  "culture",
];

export interface Activity {
  title: string;
  href: string;
  /** What the learner physically does. */
  doing: string;
  /**
   * True when no dedicated screen exists for this domain yet, so the link goes
   * to the closest real place. Being explicit about this is cheaper than
   * pretending the product is further along than it is.
   */
  approximate: boolean;
}

/**
 * One activity per domain. These are the concrete forms a milestone takes on a
 * given day; the milestone says *what capability*, this says *what you do*.
 */
export const ACTIVITIES: Record<Domain, Activity> = {
  sound: {
    title: "Tone perception drill",
    href: "/drills/tone",
    doing: "Hear the difference between tones in words and short phrases, across several voices.",
    approximate: false,
  },
  script: {
    title: "Character recognition",
    href: "/drills/characters",
    doing:
      "Read characters for sound and sense, then take unseen ones apart into the part that carries the meaning and the part that carries the sound.",
    approximate: false,
  },
  lexicon: {
    title: "Vocabulary retrieval",
    href: "/review",
    doing: "Review due cards by producing the word, not just recognising it.",
    approximate: false,
  },
  grammar: {
    title: "Grammar drill",
    href: "/drills/grammar",
    doing: "Fill-in-the-blanks, ordering and translation on one structure until it feels automatic.",
    approximate: false,
  },
  reading: {
    title: "Reading at your level",
    href: "/immerse",
    doing:
      "Read material where 95% or more of the words are already known. Skip the dictionary unless a word keeps coming back.",
    approximate: false,
  },
  listening: {
    title: "Listening drill",
    href: "/drills/listening",
    doing: "Write down what you hear, then check. Guessing from the gist teaches nothing.",
    approximate: false,
  },
  speaking: {
    title: "Speaking with feedback",
    href: "/tutors",
    doing: "Say the target structure aloud and get feedback.",
    approximate: false,
  },
  writing: {
    title: "Typing production",
    href: "/vocabulary",
    doing: "Type from dictation and fix your own sound-alike mistakes.",
    // No dedicated writing screen yet; vocabulary production is the closest
    // real thing. Filed rather than faked.
    approximate: true,
  },
  culture: {
    title: "Idiom and allusion reading",
    href: "/immerse",
    doing: "Read commentary that uses the idiom in an argument, not in a list.",
    // Reading is the retrieval practice for culture, but there is no canon
    // reader yet.
    approximate: true,
  },
  exam: {
    title: "Timed mock paper",
    href: "/exam",
    doing:
      "One fixed paper under the real section clocks, then read where the minutes and the marks actually went.",
    // Measurement is not training, so this never crowds out practice: the
    // planner only reaches for it when the other domains have nothing due.
    approximate: false,
  },
};

export type AtlasBlockKind = "review" | "milestone" | "repair";

export interface AtlasBlock {
  id: string;
  kind: AtlasBlockKind;
  /** Milestone this block produces evidence for. Null only for review. */
  milestoneId: string | null;
  domain: Domain | null;
  title: string;
  /** Why this block, in the learner's terms. */
  reason: string;
  /** The test that clears the milestone. */
  evidence: string | null;
  minutes: number;
  href: string | null;
  /** True when the link is to the closest available screen rather than a purpose-built one. */
  approximate: boolean;
  /** Marks the block that carries the day. */
  slot: "review" | "primary" | "breadth" | "repair";
}

export interface AtlasPlanInput {
  /** Milestones with real evidence behind them. */
  passed: ReadonlySet<string>;
  /** Trail goals. At least one. */
  goals: string[];
  minutesAvailable: number;
  /** Cards due right now. */
  dueCount: number;
  /**
   * Milestones whose evidence recently failed. Their remediation edges are
   * promoted above new material.
   */
  failed?: string[];
  now?: Date;
  /** Override the atlas, mainly for tests. */
  milestones?: Milestone[];
}

export interface AtlasPlan {
  date: string;
  blocks: AtlasBlock[];
  totalMinutes: number;
  budgetMinutes: number;
  /** Milestones that could be started today, best first. */
  frontier: Array<{ id: string; title: string; domain: Domain; tier: Tier }>;
  /** The milestone this day is really about. */
  focus: string | null;
  summary: string;
  warning: string | null;
}

const REVIEW_SECONDS_PER_CARD = 11;
const MIN_BLOCK = 4;
/**
 * A single milestone should not occupy a whole day. Deliberate practice
 * saturates, and a long block of one drill is massed practice by another name.
 */
const MAX_MILESTONE_MINUTES = 35;
/** Three domains is enough breadth for one day; more becomes a tour. */
const MAX_MILESTONES_PER_DAY = 3;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundMinutes(value: number): number {
  return Math.max(1, Math.round(value));
}

/** Milestones in `outstanding` whose every prerequisite is in `cleared`. */
export function frontierOf(
  milestones: Milestone[],
  outstanding: ReadonlySet<string>,
  cleared: ReadonlySet<string>,
): Milestone[] {
  return milestones.filter(
    (milestone) =>
      outstanding.has(milestone.id) &&
      milestone.requires.every((required) => cleared.has(required)),
  );
}

/**
 * How many outstanding milestones depend on this one, directly or indirectly.
 * This is the reason to do one thing rather than another: it unblocks work.
 */
export function unlockCount(
  milestones: Milestone[],
  id: string,
  outstanding: ReadonlySet<string>,
): number {
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  if (!byId.has(id)) return 0;

  // Reverse the requires edges once, then walk downstream.
  const dependants = new Map<string, string[]>();
  for (const milestone of milestones) {
    for (const required of milestone.requires) {
      const list = dependants.get(required) ?? [];
      list.push(milestone.id);
      dependants.set(required, list);
    }
  }

  const seen = new Set<string>([id]);
  const stack = [id];
  let count = 0;
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const next of dependants.get(current) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      if (outstanding.has(next)) count += 1;
      stack.push(next);
    }
  }
  return count;
}

function rank(
  milestones: Milestone[],
  outstanding: ReadonlySet<string>,
  passed: ReadonlySet<string>,
) {
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  // "Perception first" is a claim the atlas makes, so the ranking has to honour
  // it: until the learner has cleared *any* sound milestone, hearing outranks
  // everything. After that the flag turns off and normal leverage ordering
  // resumes, so this is a floor rather than a permanent bias.
  const soundStarted = [...passed].some((id) => byId.get(id)?.domain === "sound");

  return (left: Milestone, right: Milestone): number => {
    if (!soundStarted) {
      const leftSound = left.domain === "sound" ? 0 : 1;
      const rightSound = right.domain === "sound" ? 0 : 1;
      if (leftSound !== rightSound) return leftSound - rightSound;
    }
    const unlocks = unlockCount(milestones, right.id, outstanding) - unlockCount(milestones, left.id, outstanding);
    if (unlocks !== 0) return unlocks;
    const domain = DOMAIN_PRIORITY.indexOf(left.domain) - DOMAIN_PRIORITY.indexOf(right.domain);
    if (domain !== 0) return domain;
    if (left.tier !== right.tier) return left.tier - right.tier;
    return left.id.localeCompare(right.id);
  };
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function block(
  partial: Omit<AtlasBlock, "evidence" | "approximate"> & {
    milestone?: Milestone;
  },
): AtlasBlock {
  const activity = partial.milestone
    ? activityFor(partial.milestone)
    : partial.domain
      ? ACTIVITIES[partial.domain]
      : null;
  return {
    id: partial.id,
    kind: partial.kind,
    milestoneId: partial.milestoneId,
    domain: partial.domain,
    title: partial.title,
    reason: partial.reason,
    evidence: partial.milestone ? partial.milestone.evidence : null,
    minutes: partial.minutes,
    href: partial.href,
    approximate: activity ? activity.approximate : false,
    slot: partial.slot,
  };
}

/**
 * Milestones whose real screen is not the domain default.
 *
 * The script domain defaults to character recognition, but the handwriting
 * milestone is practised — and measured — on the writing canvas, which is a
 * purpose-built screen. Sending a learner who just cleared character
 * recognition to the same drill again to "handwrite 300 characters" was the
 * closest available screen, not the right one.
 */
const MILESTONE_ACTIVITIES: Record<string, Activity> = {
  "script.write-300": {
    title: "Handwriting",
    href: "/write",
    doing:
      "Write the syllabus's characters from memory and check the shape against the character. Two passes on separate attempts count a character as learned; stroke order is not graded.",
    approximate: false,
  },
};

export function activityFor(milestone: Milestone): Activity {
  return MILESTONE_ACTIVITIES[milestone.id] ?? ACTIVITIES[milestone.domain];
}

/**
 * Compose today from the atlas.
 *
 * The order is fixed and it is the whole argument of this module: clear what is
 * due, repair what just failed, then advance one milestone, then touch a second
 * domain so nothing starves.
 */
export function composeAtlasPlan(input: AtlasPlanInput): AtlasPlan {
  const milestones = input.milestones ?? MILESTONES;
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  const budget = clamp(Math.round(input.minutesAvailable), 5, 120);

  if (input.goals.length === 0) {
    throw new Error("composeAtlasPlan needs at least one goal");
  }

  const remainingOrder = remainingPath(milestones, input.goals, input.passed);
  const outstanding = new Set(remainingOrder);

  // A milestone counts as cleared for scheduling a second block once it is
  // already planned today, but not before. Passing it is a separate act.
  const clearedToday = new Set(input.passed);

  const frontierMilestones = frontierOf(milestones, outstanding, input.passed).sort(
    rank(milestones, outstanding, input.passed),
  );

  const blocks: AtlasBlock[] = [];
  let remaining = budget;

  // --- 1. Retrieval -------------------------------------------------------
  if (input.dueCount > 0) {
    const backlogMinutes = (input.dueCount * REVIEW_SECONDS_PER_CARD) / 60;
    const cap = Math.max(budget * 0.4, REVIEW_SECONDS_PER_CARD / 60);
    const minutes = roundMinutes(Math.min(backlogMinutes, cap));
    const covered = Math.min(
      input.dueCount,
      Math.floor((minutes * 60) / REVIEW_SECONDS_PER_CARD),
    );

    blocks.push(
      block({
        id: "review",
        kind: "review",
        milestoneId: null,
        domain: null,
        title: `Review ${covered} card${covered === 1 ? "" : "s"}`,
        reason:
          covered < input.dueCount
            ? `${input.dueCount} cards are due. This clears ${covered}; the rest wait their turn rather than pretending they do not exist.`
            : `All ${input.dueCount} due cards. This is the only work today that can lose ground you already paid for.`,
        minutes,
        href: "/review",
        slot: "review",
      }),
    );
    remaining -= minutes;
  }

  // --- 2. Repair ----------------------------------------------------------
  // If something just failed, its cause outranks new material. This is the
  // single behavioural difference between an atlas and a syllabus.
  //
  // The cause is often not reachable today: failing connected speech points at
  // talker variability, which itself requires isolated tones. When that happens
  // the honest move is not to drop the repair and say nothing, but to walk to
  // the deepest step on the way back that *is* reachable, and name the chain.
  let repaired = false;
  const scheduledMilestones: Milestone[] = [];

  if (input.failed && input.failed.length > 0 && remaining >= MIN_BLOCK) {
    const failedMilestone = input.failed
      .map((id) => byId.get(id))
      .find((milestone): milestone is Milestone => Boolean(milestone));

    if (failedMilestone) {
      const candidate = failedMilestone.remediate
        .map((remediation) => byId.get(remediation.id))
        .find(
          (milestone): milestone is Milestone =>
            Boolean(milestone) && !input.passed.has(milestone!.id),
        );

      const why = candidate
        ? failedMilestone.remediate.find((entry) => entry.id === candidate.id)?.because
        : undefined;

      // Deepest ancestor of the cause whose own prerequisites are satisfied.
      const reachable = candidate
        ? deepestReachable(milestones, candidate.id, input.passed)
        : null;

      if (candidate && reachable && why) {
        const minutes = roundMinutes(Math.min(Math.max(budget * 0.25, 8), remaining));
        const activity = activityFor(reachable);
        const chain = pathBetween(milestones, reachable.id, candidate.id);

        blocks.push(
          block({
            id: `repair-${reachable.id}`,
            kind: "repair",
            milestoneId: reachable.id,
            domain: reachable.domain,
            title: `${activity.title}: ${reachable.title}`,
            reason:
              reachable.id === candidate.id
                ? `You marked "${failedMilestone.title}" as not yet. More of the same will not fix it. ${why}`
                : `You marked "${failedMilestone.title}" as not yet. More of the same will not fix it. ${why} The way back runs through ${chain
                    .map((milestone) => `"${milestone.title}"`)
                    .join(", then ")} — start at the bottom.`,
            minutes,
            href: activity.href,
            slot: "repair",
            milestone: reachable,
          }),
        );
        remaining -= minutes;
        repaired = true;
        scheduledMilestones.push(reachable);
        clearedToday.add(reachable.id);
      }
    }
  }

  // --- 3. Milestones ------------------------------------------------------
  // Fill the day with up to three milestones, each capped at a single sitting.
  // Two reasons this is a loop with a cap rather than one big block:
  //
  // 1. A 90-minute day must not become 52 minutes of one tone drill. Massed
  //    practice at the same total minutes is learned worse than spread practice.
  // 2. Milestones in different domains deliberately interleave, because the
  //    domains advance at different rates and a single-domain day starves the
  //    rest.
  let focus: Milestone | null = null;

  for (let slotIndex = 0; slotIndex < MAX_MILESTONES_PER_DAY; slotIndex += 1) {
    if (remaining < MIN_BLOCK) break;

    const pool = frontierOf(milestones, outstanding, clearedToday)
      .filter((milestone) => !scheduledMilestones.some((entry) => entry.id === milestone.id))
      .sort(rank(milestones, outstanding, clearedToday));

    if (pool.length === 0) break;

    // Prefer a domain not already on the schedule; fall back to the best
    // available rather than stopping while there is time left.
    const usedDomains = new Set(scheduledMilestones.map((entry) => entry.domain));
    const chosen = pool.find((milestone) => !usedDomains.has(milestone.domain)) ?? pool[0];

    // Take a full sitting when the day allows it, and everything that is left
    // when the remainder would be too small to be useful.
    const leftover = remaining - MAX_MILESTONE_MINUTES;
    const minutes = roundMinutes(leftover >= MIN_BLOCK ? MAX_MILESTONE_MINUTES : remaining);
    const activity = activityFor(chosen);
    const unlocks = unlockCount(milestones, chosen.id, outstanding);
    const isPrimary = scheduledMilestones.length === 0;

    blocks.push(
      block({
        id: `milestone-${chosen.id}`,
        kind: "milestone",
        milestoneId: chosen.id,
        domain: chosen.domain,
        title: `${activity.title}: ${chosen.title}`,
        reason: isPrimary
          ? `${activity.doing}${
              unlocks > 0
                ? ` This one opens up ${unlocks} later goal${unlocks === 1 ? "" : "s"}.`
                : ""
            }`
          : `${DOMAIN_LABEL[chosen.domain]} is a separate skill from the block above. ${activity.doing}`,
        minutes,
        href: activity.href,
        slot: isPrimary ? "primary" : "breadth",
        milestone: chosen,
      }),
    );

    remaining -= minutes;
    scheduledMilestones.push(chosen);
    clearedToday.add(chosen.id);
    if (isPrimary) focus = chosen;
  }

  // --- 5. Order by dependency --------------------------------------------
  // The candidate order above is a priority order, not a valid teaching order.
  // A repair target can depend on the very milestone sitting behind it, and
  // scheduling the cause before its prerequisite would be incoherent. Reorder so
  // that anything scheduled today comes after its own prerequisites, and drop
  // whatever cannot be justified.
  const orderedDay = orderByDependencies(blocks, milestones, input.passed);

  const totalMinutes = orderedDay.blocks.reduce((sum, entry) => sum + entry.minutes, 0);
  // The frontier is "what could come next", so it must not include anything
  // already scheduled today — including a repair that turned out to be a
  // prerequisite step.
  const scheduledToday = new Set(
    orderedDay.blocks.map((entry) => entry.milestoneId).filter((id): id is string => Boolean(id)),
  );
  const frontier = frontierMilestones
    .filter((milestone) => !scheduledToday.has(milestone.id))
    .map((milestone) => ({
      id: milestone.id,
      title: milestone.title,
      domain: milestone.domain,
      tier: milestone.tier,
    }));

  const primary = orderedDay.blocks.find((entry) => entry.slot === "primary");
  const label = focus ? forefrontLabel(focus) : null;
  const warning = warningFor({
    budget,
    totalMinutes,
    repaired,
    failed: input.failed ?? [],
    outstandingSize: outstanding.size,
  });

  return {
    date: isoDate(input.now ?? new Date()),
    blocks: orderedDay.blocks,
    totalMinutes,
    budgetMinutes: budget,
    frontier,
    focus: primary?.milestoneId ?? (focus ? focus.id : null),
    summary: summarise(orderedDay.blocks, totalMinutes, budget, label),
    warning:
      orderedDay.dropped.length > 0
        ? `${orderedDay.dropped.length} block${orderedDay.dropped.length === 1 ? "" : "s"} could not be scheduled because a prerequisite is still outstanding. ${
            warning ?? ""
          }`.trim()
        : warning,
  };
}

/**
 * Reorder a day so no milestone is taught before its prerequisites, and drop any
 * block whose prerequisites are neither passed nor scheduled earlier the same
 * day.
 *
 * Retrieval blocks keep their position at the front: running out of time should
 * never cost review, and review has no prerequisites.
 */
export function orderByDependencies(
  candidates: AtlasBlock[],
  milestones: Milestone[],
  passed: ReadonlySet<string>,
): { blocks: AtlasBlock[]; dropped: AtlasBlock[] } {
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  const review = candidates.filter((entry) => entry.slot === "review");
  const teaching = candidates.filter((entry) => entry.slot !== "review");

  const scheduled = new Set(
    teaching.map((entry) => entry.milestoneId).filter((id): id is string => Boolean(id)),
  );

  // A block is serviceable if every unmet prerequisite is also scheduled today
  // (so it can come first) or has already been passed.
  const serviceable = new Set<string>();
  const canSchedule = (id: string, trail: Set<string>): boolean => {
    if (serviceable.has(id)) return true;
    if (passed.has(id)) return true;
    if (trail.has(id)) return false; // cycle guard; the atlas should prevent this
    const milestone = byId.get(id);
    if (!milestone) return false;
    trail.add(id);
    for (const required of milestone.requires) {
      if (passed.has(required)) continue;
      if (!scheduled.has(required)) return false;
      if (!canSchedule(required, trail)) return false;
    }
    serviceable.add(id);
    return true;
  };

  const kept: AtlasBlock[] = [];
  const dropped: AtlasBlock[] = [];
  for (const entry of teaching) {
    if (!entry.milestoneId || !canSchedule(entry.milestoneId, new Set())) {
      dropped.push(entry);
      continue;
    }
    kept.push(entry);
  }

  // Stable topological sort by prerequisite depth, then by the original priority
  // order so ties keep their intent.
  const depth = new Map<string, number>();
  const depthOf = (id: string): number => {
    const memo = depth.get(id);
    if (memo !== undefined) return memo;
    const milestone = byId.get(id);
    if (!milestone || milestone.requires.length === 0) {
      depth.set(id, 0);
      return 0;
    }
    const value =
      1 +
      Math.max(
        ...milestone.requires.map((required) => (passed.has(required) ? -1 : depthOf(required))),
      );
    depth.set(id, value);
    return value;
  };

  const positionInPriority = new Map(kept.map((entry, index) => [entry.id, index]));
  const sorted = [...kept].sort((left, right) => {
    const leftDepth = left.milestoneId ? depthOf(left.milestoneId) : 0;
    const rightDepth = right.milestoneId ? depthOf(right.milestoneId) : 0;
    if (leftDepth !== rightDepth) return leftDepth - rightDepth;
    return (positionInPriority.get(left.id) ?? 0) - (positionInPriority.get(right.id) ?? 0);
  });

  return { blocks: [...review, ...sorted], dropped };
}

function forefrontLabel(milestone: Milestone | null): string | null {
  return milestone ? `${milestone.title} (${DOMAIN_LABEL[milestone.domain]})` : null;
}

function summarise(
  blocks: AtlasBlock[],
  total: number,
  budget: number,
  focus: string | null,
): string {
  if (blocks.length === 0) {
    return "Nothing outstanding for these goals. Pick another route, or stop here for today.";
  }

  // Derive the sentence from the blocks in the order they will happen. Building
  // it from a set of present kinds would describe a different day.
  const parts: string[] = [];
  let breadthCount = 0;
  for (const block of blocks) {
    if (block.slot === "review") parts.push("clear reviews");
    else if (block.slot === "repair") parts.push("rebuild the step underneath");
    else if (block.slot === "primary") parts.push(focus ?? "move a goal forward");
    else if (block.slot === "breadth") breadthCount += 1;
  }
  if (breadthCount === 1) parts.push("touch a second skill");
  else if (breadthCount > 1) parts.push(`touch ${breadthCount} more skills`);

  return `${parts.join(", then ")} — ${total} of ${budget} minutes.`;
}

function warningFor(context: {
  budget: number;
  totalMinutes: number;
  repaired: boolean;
  failed: string[];
  outstandingSize: number;
}): string | null {
  if (context.outstandingSize === 0) return null;
  if (context.totalMinutes === 0) {
    return "Nothing could be scheduled. Either the next goal needs a step before it, or today's minutes are too short for a useful session.";
  }
  if (context.repaired) {
    return "A repair day: what did not land is not repeated. The plan goes back to the skill underneath it, after anything that skill depends on.";
  }
  if (context.failed.length > 0) {
    return "You marked something as not yet, but the step underneath it is already cleared. That result may be stale — try again before assuming a setback.";
  }
  if (context.budget < 20 && context.outstandingSize > 1) {
    return "A short day: one goal and no second skill. The other skill will lag until you can give it more time.";
  }
  if (context.totalMinutes > context.budget) {
    return "This plan runs over the budget. Drop the second-skill step first.";
  }
  return null;
}


/**
 * The deepest milestone on the path to `target` whose own prerequisites are all
 * satisfied. This is where a repair actually starts when the diagnosed cause is
 * several steps away.
 */
export function deepestReachable(
  milestones: Milestone[],
  target: string,
  passed: ReadonlySet<string>,
): Milestone | null {
  const chain = chainTo(milestones, target).filter(
    (milestone) =>
      milestone.id === target || milestones.some((entry) => entry.requires.includes(milestone.id)),
  );
  const reachable = chain.filter((milestone) =>
    milestone.requires.every((required) => passed.has(required)),
  );
  if (reachable.length === 0) return null;
  // Deepest first, then deterministic by id.
  return reachable.sort((left, right) => {
    if (left.tier !== right.tier) return right.tier - left.tier;
    return left.id.localeCompare(right.id);
  })[0];
}

/**
 * The direct dependency path from `from` to `to`, exclusive of `from`. Used to
 * name the steps a learner still has to pass, without listing every unrelated
 * branch of the graph.
 */
export function pathBetween(
  milestones: Milestone[],
  from: string,
  to: string,
): Milestone[] {
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  const ancestors = (id: string): Set<string> => {
    const seen = new Set<string>([id]);
    const stack = [id];
    while (stack.length > 0) {
      const current = stack.pop()!;
      const milestone = byId.get(current);
      if (!milestone) continue;
      for (const required of milestone.requires) {
        if (seen.has(required)) continue;
        seen.add(required);
        stack.push(required);
      }
    }
    return seen;
  };

  // Steps between the two: everything the target depends on that itself depends
  // on the starting point. Filtering the other way round would drop every
  // intermediate milestone, because a prerequisite never depends on its own
  // dependants.
  const path = [...ancestors(to)]
    .map((id) => byId.get(id))
    .filter((milestone): milestone is Milestone => Boolean(milestone))
    .filter((milestone) => milestone.id !== from && milestone.id !== to)
    .filter((milestone) => ancestors(milestone.id).has(from));

  return path.sort((left, right) => left.tier - right.tier || left.id.localeCompare(right.id));
}

/** Every milestone between the entry points and `target`, inclusive. */
export function chainTo(milestones: Milestone[], target: string): Milestone[] {
  const byId = new Map(milestones.map((milestone) => [milestone.id, milestone]));
  const seen = new Set<string>();
  const ordered: Milestone[] = [];
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const milestone = byId.get(id);
    if (!milestone) return;
    ordered.push(milestone);
    for (const required of milestone.requires) visit(required);
  };
  visit(target);
  return ordered;
}

/** The single next thing to do, for a widget that has no room for a plan. */
export function nextMilestone(
  passed: ReadonlySet<string>,
  goals: string[],
  milestones: Milestone[] = MILESTONES,
): Milestone | null {
  const ordered = remainingPath(milestones, goals, passed);
  if (ordered.length === 0) return null;
  const outstanding = new Set(ordered);
  const frontier = frontierOf(milestones, outstanding, passed).sort(rank(milestones, outstanding, passed));
  return frontier[0] ?? null;
}
