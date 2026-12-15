import type { Metadata } from "next";
import Link from "next/link";

import {
  DOMAINS,
  DOMAIN_BLURB,
  DOMAIN_LABEL,
  TIERS,
  TIER_DEFINITIONS,
  estimatePath,
  repairPlan,
  type Milestone,
} from "@/lib/atlas/graph";
import { MILESTONES } from "@/lib/atlas/milestones";
import { TRAILS, composeTrail } from "@/lib/atlas/trails";
import {
  EXISTING_SUPPLY,
  annualNativeSupply,
  coverageFor,
  indexingEffortHours,
  libraryPlan,
  usableFraction,
} from "@/lib/atlas/corpus";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "The atlas",
  description:
    "The whole map of Mandarin: nine skills and the exam that checks them, five stages from first contact to unadapted reading, and seven routes to a goal.",
};

const numberFormat = new Intl.NumberFormat("en-US");

const DOMAIN_ORDER = new Map(DOMAINS.map((domain, index) => [domain, index]));

function sortMilestones(items: Milestone[]): Milestone[] {
  return [...items].sort(
    (a, b) => (DOMAIN_ORDER.get(a.domain) ?? 0) - (DOMAIN_ORDER.get(b.domain) ?? 0),
  );
}

function formatHours(hours: number): string {
  if (!Number.isFinite(hours)) return "—";
  if (hours >= 1000) return `${(hours / 1000).toFixed(1)}k`;
  return `${Math.round(hours)}`;
}

const TIER_TONE: Record<number, string> = {
  1: "border-border bg-background",
  2: "border-border bg-muted/40",
  3: "border-border bg-muted/60",
  4: "border-border bg-muted/80",
  5: "border-border bg-muted",
};

export default function AtlasPage() {
  const full = estimatePath(
    MILESTONES,
    MILESTONES.map((milestone) => milestone.id),
  );
  const plan = libraryPlan(MILESTONES);
  const byTier = TIERS.map((tier) => ({
    tier,
    definition: TIER_DEFINITIONS.find((entry) => entry.tier === tier)!,
    items: sortMilestones(MILESTONES.filter((milestone) => milestone.tier === tier)),
  }));

  const trails = TRAILS.map((trail) => ({
    trail,
    plan: composeTrail(MILESTONES, trail),
    withDetours: composeTrail(
      MILESTONES,
      trail,
      new Set(),
      trail.detours.map((detour) => detour.id),
    ),
  }));

  const listenFailure = repairPlan(MILESTONES, "listening.news");

  return (
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/hsk"
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Lessons
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Atlas
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-3xl space-y-3">
          <h1 className="font-display text-display">The atlas</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            The lesson list is a straight line because a syllabus has to be, not because
            anyone learns that way. This is the real shape: nine skills that move at
            different speeds, plus the exam that checks them. Some skills unlock others, and
            when a goal does not stick the fix is often somewhere else entirely.
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Nothing here is a lesson. Each goal below is something a stranger could test, and
            each one names where to go if it is not working yet.
          </p>
        </header>

        <section aria-labelledby="scale-heading" className="mt-10">
          <h2 id="scale-heading" className="text-lg font-semibold">
            What you spend, and what has to exist
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="rounded-chip border border-border bg-card p-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Your study time
              </p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">
                {numberFormat.format(full.totalHours)} h
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Focused study plus all the listening and reading along the way, from the first
                tone to reading the classics. This is what you spend.
              </p>
            </div>
            <div className="rounded-chip border border-border bg-card p-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Material needed
              </p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">
                {numberFormat.format(Math.round(plan.totalHours))} h
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Material that has to exist so every level has something to read or hear with at
                least 95% of the words already known.
              </p>
            </div>
            <div className="rounded-chip border border-border bg-card p-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Made in China each year
              </p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">
                {numberFormat.format(Math.round(annualNativeSupply()))} h
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                You do not have to run out of things to watch or read. The hard part is sorting it
                by difficulty, not making more of it.
              </p>
            </div>
          </div>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            The gap between the first two numbers is the whole task. Of{" "}
            {numberFormat.format(Math.round(plan.totalHours))} hours of material, only{" "}
            <strong className="font-semibold text-foreground">
              {numberFormat.format(Math.round(plan.authoredHours))}
            </strong>{" "}
            have to be written from scratch, because below 3,000 words unadapted material is out
            of reach and graded content has to be made. The other{" "}
            <strong className="font-semibold text-foreground">
              {numberFormat.format(Math.round(plan.indexedHours))}
            </strong>{" "}
            already exist and need levelling, transcription and vocabulary notes. China makes{" "}
            {plan.supplyRatio.toFixed(1)}× the indexed requirement every year.
          </p>
        </section>

        <section aria-labelledby="domains-heading" className="mt-10">
          <h2 id="domains-heading" className="text-lg font-semibold">
            Nine skills, and the exam
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            They do not move together. Reading usually runs years ahead of speaking, listening
            levels off first and stays there longest, and writing lags everything. A plan that
            pushes all nine at the same pace is how someone finishes a course unable to read a
            menu.
          </p>
          <dl className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {DOMAINS.map((domain) => {
              const items = MILESTONES.filter((milestone) => milestone.domain === domain);
              const hours = items.reduce(
                (sum, milestone) => sum + milestone.hours + milestone.inputHours,
                0,
              );
              return (
                <div key={domain} className="rounded-chip border border-border bg-card p-3">
                  <dt className="flex items-baseline justify-between gap-2 font-medium">
                    {DOMAIN_LABEL[domain]}
                    <span className="text-xs font-normal tabular-nums text-muted-foreground">
                      {formatHours(hours)} h
                    </span>
                  </dt>
                  <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {DOMAIN_BLURB[domain]}
                  </dd>
                  <dd className="mt-2 text-xs text-muted-foreground">
                    {items.length} goals · stage {Math.min(...items.map((m) => m.tier))}–
                    {Math.max(...items.map((m) => m.tier))}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        <section aria-labelledby="graph-heading" className="mt-10">
          <h2 id="graph-heading" className="text-lg font-semibold">
            The whole map
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            Stages run from first contact at the top to classical reading at the bottom. Within a
            stage, goals are grouped by skill. Each goal names what comes before it, and where to
            go instead if it does not stick yet.
          </p>

          <ol className="mt-4 space-y-4">
            {byTier.map(({ tier, definition, items }) => (
              <li key={tier} className={`rounded-chip border p-4 ${TIER_TONE[tier]}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">
                    <span className="mr-2 rounded-chip border border-border bg-background px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                      Stage {tier}
                    </span>
                    {definition.name}
                  </h3>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    ~{numberFormat.format(definition.cumulativeHours)} h in total
                    {definition.hsk ? ` · HSK ${definition.hsk === 7 ? "7-9" : definition.hsk}` : ""}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {definition.unlocks}
                </p>

                <ul className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {items.map((milestone) => (
                    <li
                      key={milestone.id}
                      className="rounded-chip border border-border/70 bg-background/70 p-3"
                    >
                      <p className="flex items-baseline justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {DOMAIN_LABEL[milestone.domain]}
                        <span className="font-normal tabular-nums">
                          {milestone.hours} h
                        </span>
                      </p>
                      <p className="mt-0.5 text-sm font-medium leading-snug">
                        {milestone.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {milestone.can}
                      </p>
                      {milestone.requires.length > 0 ? (
                        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                          <span className="font-semibold">after</span>{" "}
                          {milestone.requires
                            .map((id) => MILESTONES.find((m) => m.id === id)?.title ?? id)
                            .join(", ")}
                        </p>
                      ) : (
                        <p className="mt-2 text-[11px] font-semibold text-success">
                          start here
                        </p>
                      )}
                      {milestone.remediate.length > 0 ? (
                        <p className="mt-1 text-[11px] leading-snug text-warning">
                          <span className="font-semibold">if this stalls →</span>{" "}
                          {milestone.remediate
                            .map((entry) => MILESTONES.find((m) => m.id === entry.id)?.title ?? entry.id)
                            .join(", ")}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="failure-heading" className="mt-10 rounded-chip border border-border bg-card p-5">
          <h2 id="failure-heading" className="text-lg font-semibold">
            What to do when a goal is not met
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            This is the part a syllabus never tells you, and the part a good teacher says in one
            sentence. Say you cannot follow the news yet. Listening to more news is the worst
            thing to try.
          </p>
          <div className="mt-3 space-y-2">
            {listenFailure.repairs.map((repair) => (
              <div key={repair.id} className="rounded-chip border border-warning/30 bg-warning/5 p-3">
                <p className="text-sm font-medium">
                  Not more news → <span className="text-warning">{repair.title}</span>
                  <span className="ml-2 text-xs font-normal tabular-nums text-muted-foreground">
                    {repair.hours} h
                  </span>
                </p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{repair.because}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="trails-heading" className="mt-10">
          <h2 id="trails-heading" className="text-lg font-semibold">
            Seven routes to a goal
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            A route starts from a real reason to learn and adds the detours and loops a real
            learner hits along the way. The hours are worked out from the goals, never typed in
            by hand. Every route says what its shortcut costs, because hiding that turns a map
            into a sales pitch.
          </p>

          <ul className="mt-4 grid gap-4 lg:grid-cols-2">
            {trails.map(({ trail, plan: route, withDetours }) => (
              <li key={trail.id}>
                <article className="flex h-full flex-col rounded-chip border border-border bg-card p-5">
                  <header className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold leading-tight">{trail.name}</h3>
                    <span className="rounded-chip border border-border px-2 py-0.5 text-xs font-semibold tabular-nums">
                      {numberFormat.format(Math.round(route.totalHours))} h
                    </span>
                  </header>
                  <p className="mt-1 text-sm text-muted-foreground">{trail.goal}</p>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {trail.forWhom}
                  </p>

                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-chip border border-border/70 bg-background/40 px-2.5 py-2">
                      <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        Goals
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums">{route.steps.length}</dd>
                    </div>
                    <div className="rounded-chip border border-border/70 bg-background/40 px-2.5 py-2">
                      <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        With every branch
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums">
                        {numberFormat.format(Math.round(withDetours.totalHours))} h
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Loops you will hit
                    </p>
                    <ul className="mt-1 space-y-1.5">
                      {trail.loops.map((loop) => (
                        <li key={`${loop.at}-${loop.backTo}`} className="text-sm leading-relaxed text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {MILESTONES.find((m) => m.id === loop.at)?.title}
                          </span>{" "}
                          → back to{" "}
                          <span className="font-medium text-foreground">
                            {MILESTONES.find((m) => m.id === loop.backTo)?.title}
                          </span>
                          . {loop.why}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Branches that still arrive
                    </p>
                    <ul className="mt-1 space-y-1">
                      {trail.detours.map((detour) => (
                        <li key={detour.id} className="text-sm leading-relaxed text-muted-foreground">
                          <span className="font-medium text-foreground">{detour.title}</span>
                          {detour.inputHours > 0 ? (
                            <span className="ml-1 text-xs tabular-nums">(+{detour.inputHours} h)</span>
                          ) : null}
                          . {detour.why}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {trail.shortcut ? (
                    <p className="mt-3 border-t border-border pt-3 text-sm leading-relaxed text-muted-foreground">
                      <span className="font-semibold text-warning">
                        Shortcut, and its cost:
                      </span>{" "}
                      {trail.shortcut.cost}
                    </p>
                  ) : null}
                </article>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="coverage-heading" className="mt-10">
          <h2 id="coverage-heading" className="text-lg font-semibold">
            Why the library has to be tens of thousands of hours
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            How much you understand depends on how many of the words you already know, not on
            how much material exists. A 100,000-hour library is not 100,000 usable hours for a
            beginner — it is almost none. These numbers are estimates from research on how much
            known vocabulary it takes to understand real text.
          </p>

          <div
            className="mt-4 overflow-x-auto rounded-chip border border-border"
            // The table is wider than a phone. A scroll container that cannot
            // take focus is unreachable for a keyboard user: they can see the
            // first two columns and no way to pan to the rest.
            role="region"
            aria-label="Coverage by vocabulary size"
            tabIndex={0}
          >
            <table className="w-full min-w-[42rem] border-collapse text-sm">
              <caption className="sr-only">
                Usable share of native material and hours of material needed, by stage
              </caption>
              <thead>
                <tr className="border-b border-border bg-muted/60 text-left">
                  <th scope="col" className="px-3 py-2 font-semibold">Stage</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Words</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Coverage</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Usable share of native</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Study hours</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Material hours</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Where it comes from</th>
                </tr>
              </thead>
              <tbody>
                {plan.requirements.map((requirement) => (
                  <tr key={requirement.tier} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-2 tabular-nums">{requirement.tier}</td>
                    <td className="px-3 py-2 tabular-nums">{numberFormat.format(requirement.words)}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {(coverageFor(requirement.words) * 100).toFixed(1)}%
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {requirement.usableFraction === 0
                        ? "none"
                        : `${(usableFraction(requirement.words) * 100).toFixed(0)}%`}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{numberFormat.format(requirement.guidedHours)} h</td>
                    <td className="px-3 py-2 font-semibold tabular-nums">
                      {numberFormat.format(Math.round(requirement.libraryHours))} h
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={
                          requirement.source === "authored"
                            ? "rounded-chip border border-success/40 bg-success/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-success"
                            : "rounded-chip border border-brand/40 bg-brand/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-brand"
                        }
                      >
                        {requirement.source === "authored" ? "made for you" : "already exists"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-chip border border-border bg-card p-4">
              <p className="text-sm font-semibold">What has to be made</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {numberFormat.format(Math.round(plan.authoredHours))} h
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Graded audio and text for the early stages, where unadapted material is out of
                reach below 3,000 words. At roughly six hours of work per finished hour, that is{" "}
                <span className="font-semibold tabular-nums text-foreground">
                  {numberFormat.format(Math.round(plan.productionEffortHours))}
                </span>{" "}
                hours. Large, but finite, and the only part that has to be created from scratch.
              </p>
            </div>
            <div className="rounded-chip border border-border bg-card p-4">
              <p className="text-sm font-semibold">What has to be sorted</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {numberFormat.format(Math.round(plan.indexedHours))} h
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Broadcast, podcast and drama that already exists, marked up against the words a
                learner knows. At about nine minutes of review per hour of media, that is{" "}
                <span className="font-semibold tabular-nums text-foreground">
                  {numberFormat.format(Math.round(indexingEffortHours(plan.indexedHours)))}
                </span>{" "}
                hours, most of which can be done by machine. Chinese television alone makes{" "}
                {numberFormat.format(EXISTING_SUPPLY.tvHoursPerYear)} hours a year.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="next-heading" className="mt-10 rounded-chip border border-border bg-card p-5">
          <h2 id="next-heading" className="text-lg font-semibold">
            How this is used
          </h2>
          <ul className="mt-2 space-y-2 text-sm leading-relaxed text-muted-foreground">
            <li>
              <strong className="font-medium text-foreground">
                A goal clears when there is proof.
              </strong>{" "}
              Where the app can measure a skill it does, instead of asking you to tick a box. Two
              learners at the same HSK level get different plans when their evidence differs.
            </li>
            <li>
              <strong className="font-medium text-foreground">Today&apos;s plan follows the map.</strong>{" "}
              Your plan on Today picks the next goal you have not cleared yet, chooses the
              activity that proves it, and sends you to the right place when a goal is not
              sticking.
            </li>
            <li>
              <strong className="font-medium text-foreground">
                Your known words decide what you see.
              </strong>{" "}
              Every video and article is checked against the words you know, so the immersion
              list becomes a sensible queue rather than a pile of links.
            </li>
          </ul>
          <p className="mt-4 flex flex-wrap gap-2 text-sm">
            <Link
              href="/plan"
              className="rounded-chip border border-border px-3 py-1.5 font-medium hover:bg-muted"
            >
              Today&apos;s plan
            </Link>
            <Link
              href="/shapes"
              className="rounded-chip border border-border px-3 py-1.5 font-medium hover:bg-muted"
            >
              Study shapes
            </Link>
            <Link
              href="/immerse"
              className="rounded-chip border border-border px-3 py-1.5 font-medium hover:bg-muted"
            >
              Immersion sources
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
