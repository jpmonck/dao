import Link from "next/link";
import {
  AudioLines,
  BookOpen,
  CalendarCheck,
  Check,
  Compass,
  Headphones,
  ListChecks,
  Mic,
  Route,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DayOnePreview } from "@/components/landing/day-one-preview";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { displaySerif } from "@/lib/fonts/display";

const STATS = [
  { value: "175", label: "units, HSK 1 through 7–9" },
  { value: "10,940", label: "corpus words with pinyin, tone and gloss" },
  { value: "593", label: "official grammar points, drilled from real examples" },
  { value: "1,151", label: "authored dialogue turns, all vocabulary-constrained" },
];

const TRY = [
  {
    href: "/drills/tone",
    icon: AudioLines,
    title: "Tone pairs",
    body: "Hear one syllable, pick the tone. Then two syllables, where sandhi bites: 老师 against 老实.",
    cta: "Train your ear",
  },
  {
    href: "/drills/listening",
    icon: Headphones,
    title: "Listening",
    body: "Lines from real dialogues, spoken once. Choose what they meant; slow it down if you need to.",
    cta: "Listen now",
  },
  {
    href: "/pronounce",
    icon: Mic,
    title: "Pitch studio",
    body: "Speak into the microphone and see your pitch curve against the target contour, with a coach's note.",
    cta: "Record a word",
  },
  {
    href: "/today",
    icon: CalendarCheck,
    title: "Today's session",
    body: "Placement and drill evidence become one session — retrieval, a lesson, practice — with an end card that says what to do tomorrow. No account.",
    cta: "Start today's session",
  },
];

const STEPS = [
  {
    href: "/placement",
    icon: Compass,
    title: "1. Place",
    body: "A short ladder test estimates your band. No account needed; the result stays in your browser.",
  },
  {
    href: "/hsk",
    icon: BookOpen,
    title: "2. Learn",
    body: "Each unit teaches new words in a scripted listen-and-respond lesson, then reads a dialogue that uses only vocabulary you have met.",
  },
  {
    href: "/drills",
    icon: ListChecks,
    title: "3. Drill",
    body: "Tone minimal pairs, grammar from the official examples, and listening comprehension. Evidence feeds your next plan.",
  },
  {
    href: "/tutors",
    icon: Users,
    title: "4. Speak",
    body: "Shadow a dialogue, take a role in it, or sit a scripted session with a tutor who has a register and a memory of your attempts.",
  },
];

export default function LandingPage() {
  return (
    <div className={`min-h-screen bg-background ${displaySerif.variable}`}>
      <nav className="border-b border-border bg-surface/80 backdrop-blur-sm">
        <div className="container mx-auto flex h-16 flex-wrap items-center justify-between gap-3 px-4">
          <Link href="/" className="flex items-center gap-2" aria-label="Dao home">
            <div className="text-2xl font-bold text-seal">道</div>
            <div className="text-sm text-text-muted">Dao</div>
          </Link>
          <div className="flex items-center gap-2 sm:gap-4">
            <Link href="/today" className="hidden text-sm text-text-muted hover:text-text sm:inline">
              Today
            </Link>
            <Link href="/hsk" className="hidden text-sm text-text-muted hover:text-text sm:inline">
              Lessons
            </Link>
            <Link href="/drills" className="hidden text-sm text-text-muted hover:text-text sm:inline">
              Drills
            </Link>
            <Link href="/tutors" className="hidden text-sm text-text-muted hover:text-text sm:inline">
              Tutors
            </Link>
            <ThemeToggle />
            <Button asChild variant="ghost">
              <Link href="/auth/login">Login</Link>
            </Button>
            {/* At 320px the theme toggle and login already fill the bar, and the
                hero below repeats this call to action in full width. */}
            <Button asChild className="hidden sm:block">
              <Link href="/placement">Check my level</Link>
            </Button>
          </div>
        </div>
      </nav>

      <main>
      {/* The one permitted gradient gesture in the product: a jade wash behind
          the hero only. Painted from --hero-wash so low-sensory can turn it off. */}
      <div className="hero-wash border-b border-border">
        <section className="container mx-auto grid items-center gap-14 px-4 py-16 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:py-24">
          <div>
            <p className="mb-5 inline-flex rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-micro font-semibold uppercase text-brand">
              Free for everyone · no account needed
            </p>
            <h1 className="font-display text-display text-text">
              Learn Chinese from{" "}
              <br />
              <span className="text-brand">the sound up</span>
            </h1>
            <p className="mt-6 max-w-xl text-lede text-text-muted">
              <span lang="zh-CN" className="font-medium text-text">
                买
              </span>{" "}
              is to buy.{" "}
              <span lang="zh-CN" className="font-medium text-text">
                卖
              </span>{" "}
              is to sell. One tone apart — and the reason beginners stay quiet.
              Dao starts where that fear is: the four tones first, then the words
              built on them, then conversation. About ten minutes a day takes you
              from{" "}
              <span lang="zh-CN" className="font-medium text-text">
                你好
              </span>{" "}
              to reading the news.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href="/hsk/1">Start the first lesson</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
                <Link href="/drills/tone">Hear a tone pair</Link>
              </Button>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-caption text-text-muted">
              <li className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                No account needed
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                Every lesson free, permanently
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                Progress saved in this browser
              </li>
            </ul>
          </div>

          <DayOnePreview />
        </section>
      </div>

      <section className="container mx-auto px-4 pb-8" aria-labelledby="try-heading">
        <h2 id="try-heading" className="sr-only">Try it right now</h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {TRY.map((item) => (
            <Card key={item.href} className="border-border">
              <CardContent className="flex h-full flex-col pt-6">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-chip bg-brand/10">
                  <item.icon className="h-5 w-5 text-brand" aria-hidden="true" />
                </div>
                <h3 className="mb-2 text-h3 text-text">{item.title}</h3>
                <p className="mb-4 flex-1 text-sm text-text-muted">{item.body}</p>
                <Link href={item.href} className="text-sm font-medium text-brand hover:underline">
                  {item.cta} →
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="container mx-auto px-4 py-16">
        <h2 className="mb-10 text-center text-h2 text-text">
          What is actually inside
        </h2>
        <dl className="mx-auto grid max-w-5xl gap-6 text-center sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map((stat) => (
            <div key={stat.label} className="rounded-panel border border-border bg-surface p-6">
              <dt className="sr-only">{stat.label}</dt>
              <dd>
                <span className="block text-3xl font-bold tabular-nums text-text">
                  {stat.value}
                </span>
                <span className="mt-1 block text-sm text-text-muted">{stat.label}</span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mx-auto mt-6 max-w-2xl text-center text-sm text-text-muted">
          Words, characters and grammar come from the official HSK lists and a
          dictionary corpus. Nothing in a lesson is a generated sentence: the
          dialogue is authored under each unit&apos;s vocabulary, and the
          grammar drills quote the official examples verbatim.
        </p>
      </section>

      <section className="container mx-auto px-4 py-12">
        <h2 className="mb-10 text-center text-h2 text-text">
          A path, not a feed
        </h2>
        <ol className="mx-auto grid max-w-5xl gap-6 sm:grid-cols-2">
          {STEPS.map((step) => (
            <li key={step.title}>
              <Link href={step.href} className="group block h-full">
                <Card className="h-full border-border transition-colors group-hover:border-brand/40">
                  <CardContent className="flex gap-4 pt-6">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-chip bg-surface">
                      <step.icon className="h-5 w-5 text-text" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="mb-1 font-semibold text-text">{step.title}</h3>
                      <p className="text-sm text-text-muted">{step.body}</p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="container mx-auto px-4 py-8">
        <div className="mx-auto max-w-3xl rounded-panel border border-border bg-surface p-6">
          <div className="flex items-start gap-3">
            <Compass className="mt-0.5 h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
            <div>
              <h2 className="text-h3 text-text">Free, forever</h2>
              <p className="mt-1 text-sm text-text-muted">
                Every unit, drill, dialogue, reading and practice paper on this
                site is free, with no subscription and no paid tier. An account
                does one thing: it carries your progress to another device. If
                you never make one, nothing you can learn here is missing —
                your place is kept in this browser.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="container mx-auto px-4 py-8">
        <div className="mx-auto max-w-3xl rounded-panel border border-border bg-surface p-6">
          <div className="flex items-start gap-3">
            <Route className="mt-0.5 h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
            <div>
              <h2 className="text-h3 text-text">What we will not claim</h2>
              <p className="mt-1 text-sm text-text-muted">
                Automatic pitch scoring is a screening signal, not a verdict: it
                compares your contour with a template and explains the geometry,
                but it is not a human rating of your accent. Placement is
                evidence from a short test, not a certificate. The HSK band names
                describe the vocabulary and grammar a unit uses; they are not an
                official score.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="container mx-auto px-4 py-16 text-center">
        <div className="mx-auto max-w-2xl rounded-panel bg-brand p-10 text-brand-contrast sm:p-12">
          <h2 className="mb-4 text-h2">Start where you actually are</h2>
          <p className="mb-8 text-brand-contrast/85">
            Take the placement ladder, then open the unit it points at. You can
            always go back; the plan will follow you. No account needed, and
            nothing here costs anything.
          </p>
          <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" variant="secondary" className="w-full sm:w-auto">
              <Link href="/placement">Check my level</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="w-full border-brand-contrast/60 bg-transparent text-brand-contrast hover:bg-brand-contrast/10 sm:w-auto"
            >
              <Link href="/hsk/1">Open HSK 1</Link>
            </Button>
          </div>
          <p className="mt-4 text-sm text-brand-contrast">
            An account is optional and does one thing: it carries your progress
            to another device.
          </p>
        </div>
      </section>
      </main>

      <footer className="border-t bg-surface">
        <div className="container mx-auto flex flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-text-muted">
          <div>
            <p>© 2026 Dao · <span lang="zh-CN">华语指导</span></p>
            <p className="mt-1 text-text-muted">
              Free forever. No subscription, no paid tier. A gift, not a funnel.
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <Link href="/today" className="hover:text-text">
              Today&apos;s session
            </Link>
            <Link href="/hsk" className="hover:text-text">
              Lessons
            </Link>
            <Link href="/drills" className="hover:text-text">
              Drills
            </Link>
            <Link href="/pronounce" className="hover:text-text">
              Speaking
            </Link>
            <Link href="/placement" className="hover:text-text">
              Placement
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
