import Link from "next/link";
import {
  AudioLines,
  BookOpen,
  CalendarCheck,
  Compass,
  Headphones,
  ListChecks,
  Mic,
  Route,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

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
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100">
      <nav className="border-b bg-white/80 backdrop-blur-sm">
        <div className="container mx-auto flex h-16 flex-wrap items-center justify-between gap-3 px-4">
          <Link href="/" className="flex items-center gap-2" aria-label="Dao home">
            <div className="text-2xl font-bold text-slate-900">道</div>
            <div className="text-sm text-slate-600">Dao</div>
          </Link>
          <div className="flex items-center gap-2 sm:gap-4">
            <Link href="/today" className="hidden text-sm text-slate-600 hover:text-slate-900 sm:inline">
              Today
            </Link>
            <Link href="/hsk" className="hidden text-sm text-slate-600 hover:text-slate-900 sm:inline">
              HSK path
            </Link>
            <Link href="/drills" className="hidden text-sm text-slate-600 hover:text-slate-900 sm:inline">
              Drills
            </Link>
            <Link href="/tutors" className="hidden text-sm text-slate-600 hover:text-slate-900 sm:inline">
              Tutors
            </Link>
            <Link href="/auth/login">
              <Button variant="ghost">Login</Button>
            </Link>
            <Link href="/placement">
              <Button>Check my level</Button>
            </Link>
          </div>
        </div>
      </nav>

      <section className="container mx-auto px-4 py-20 text-center sm:py-24">
        <p className="mx-auto mb-5 inline-flex rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-blue-700">
          HSK 1 → HSK 7–9, built end to end
        </p>
        <h1 className="mb-6 text-balance text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl md:text-6xl">
          Learn Mandarin the way
          <br />
          <span className="text-blue-600">ears and mouths actually learn</span>
        </h1>
        <p className="mx-auto mb-8 max-w-2xl text-pretty text-lg text-slate-600">
          Tone contrasts before vocabulary lists. Dialogue you can shadow before
          grammar tables. A daily plan that says why each block is there. Every
          word, example and line traced to the official HSK corpus.
        </p>
        <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Link href="/hsk/1">
            <Button size="lg" className="w-full sm:w-auto">
              Start HSK 1 free
            </Button>
          </Link>
          <Link href="/drills/tone">
            <Button size="lg" variant="outline" className="w-full sm:w-auto">
              Try a tone drill
            </Button>
          </Link>
        </div>
        <p className="mt-4 text-sm text-slate-500">
          No account needed to drill, place, or record your pitch. Free, forever
          — no subscription, no paid tier, nothing locked.
        </p>
      </section>

      <section className="container mx-auto px-4 pb-8">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {TRY.map((item) => (
            <Card key={item.href} className="border-slate-200">
              <CardContent className="flex h-full flex-col pt-6">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-blue-100">
                  <item.icon className="h-5 w-5 text-blue-700" aria-hidden="true" />
                </div>
                <h3 className="mb-2 text-lg font-semibold text-slate-900">{item.title}</h3>
                <p className="mb-4 flex-1 text-sm text-slate-600">{item.body}</p>
                <Link href={item.href} className="text-sm font-medium text-blue-700 hover:underline">
                  {item.cta} →
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="container mx-auto px-4 py-16">
        <h2 className="mb-10 text-center text-3xl font-bold text-slate-900">
          What is actually inside
        </h2>
        <dl className="mx-auto grid max-w-5xl gap-6 text-center sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map((stat) => (
            <div key={stat.label} className="rounded-xl border border-slate-200 bg-white p-6">
              <dt className="sr-only">{stat.label}</dt>
              <dd>
                <span className="block text-3xl font-bold tabular-nums text-slate-900">
                  {stat.value}
                </span>
                <span className="mt-1 block text-sm text-slate-600">{stat.label}</span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mx-auto mt-6 max-w-2xl text-center text-sm text-slate-500">
          Words, characters and grammar come from the official HSK lists and a
          dictionary corpus. Nothing in a lesson is a generated sentence: the
          dialogue is authored under each unit&apos;s vocabulary, and the
          grammar drills quote the official examples verbatim.
        </p>
      </section>

      <section className="container mx-auto px-4 py-12">
        <h2 className="mb-10 text-center text-3xl font-bold text-slate-900">
          A path, not a feed
        </h2>
        <ol className="mx-auto grid max-w-5xl gap-6 sm:grid-cols-2">
          {STEPS.map((step) => (
            <li key={step.title}>
              <Link href={step.href} className="group block h-full">
                <Card className="h-full border-slate-200 transition-colors group-hover:border-blue-300">
                  <CardContent className="flex gap-4 pt-6">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                      <step.icon className="h-5 w-5 text-slate-700" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="mb-1 font-semibold text-slate-900">{step.title}</h3>
                      <p className="text-sm text-slate-600">{step.body}</p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="container mx-auto px-4 py-8">
        <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-start gap-3">
            <Compass className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-slate-900">Free, forever</h2>
              <p className="mt-1 text-sm text-slate-600">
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
        <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-start gap-3">
            <Route className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-slate-900">What we will not claim</h2>
              <p className="mt-1 text-sm text-slate-600">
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
        <div className="mx-auto max-w-2xl rounded-2xl bg-gradient-to-r from-blue-600 to-blue-700 p-10 text-white sm:p-12">
          <h2 className="mb-4 text-3xl font-bold">Start where you actually are</h2>
          <p className="mb-8 text-blue-100">
            Take the placement ladder, then open the unit it points at. You can
            always go back; the plan will follow you. No account needed, and
            nothing here costs anything.
          </p>
          <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/placement">
              <Button size="lg" variant="secondary" className="w-full sm:w-auto">
                Check my level
              </Button>
            </Link>
            <Link href="/hsk/1">
              <Button
                size="lg"
                variant="outline"
                className="w-full border-white/60 bg-transparent text-white hover:bg-white/10 sm:w-auto"
              >
                Open HSK 1
              </Button>
            </Link>
          </div>
          <p className="mt-4 text-sm text-blue-200">
            An account is optional and does one thing: it carries your progress
            to another device.
          </p>
        </div>
      </section>

      <footer className="border-t bg-white">
        <div className="container mx-auto flex flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-slate-600">
          <div>
            <p>© 2026 Dao · 华语指导</p>
            <p className="mt-1 text-slate-500">
              Free forever. No subscription, no paid tier. A gift, not a funnel.
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <Link href="/today" className="hover:text-slate-900">
              Today&apos;s session
            </Link>
            <Link href="/hsk" className="hover:text-slate-900">
              HSK spine
            </Link>
            <Link href="/drills" className="hover:text-slate-900">
              Drills
            </Link>
            <Link href="/pronounce" className="hover:text-slate-900">
              Speaking
            </Link>
            <Link href="/placement" className="hover:text-slate-900">
              Placement
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
