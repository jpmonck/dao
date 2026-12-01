import type { Metadata } from "next";
import Link from "next/link";

import { NewsDrill } from "@/components/drills/NewsDrill";
import { newsItems, askableNewsItems, newsItem } from "@/lib/reading/news";
import { NEWS_POINT } from "@/lib/reading/news-shared";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Unseen news · Dao",
  description:
    "Read an unseen 150-character news item, then answer twenty character and ten compound questions drawn from it. Milestone script.char-1800.",
};

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string }>;
}) {
  const params = await searchParams;
  const askable = askableNewsItems();
  const all = newsItems();
  const chosen = (params.item ? newsItem(params.item) : null) ?? askable[0] ?? null;

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/drills"
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Drills
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Unseen news
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Milestone script.char-1800 · point {NEWS_POINT}
          </p>
          <h1 className="font-display text-display">Unseen news</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            A 150-character news report you have not met anywhere in the app. Read it once, then
            answer twenty questions about how its characters are pronounced and ten about what its
            compounds mean. Both are four-way, so a score near the bar cannot come from guessing.
          </p>
        </header>

        <section
          aria-labelledby="bar-heading"
          className="mt-6 rounded-panel border border-border bg-card p-4"
        >
          <h2 id="bar-heading" className="text-base font-semibold">
            The bar, and what is sampled
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">script.char-1800</span> asks for 95% of the
            characters in an unseen 150-character news item recognised and 80% of its compounds
            glossed. Twenty characters is enough to express 95% — nineteen of twenty — and ten
            compounds enough to express 80% — eight of ten. Characters are sampled evenly through the
            text rather than from the opening sentence, and characters with more than one common
            reading are excluded, because the pinyin table gives one reading each.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Below 70% of characters or 50% of compounds the item is recorded as failed — that is a
            real falsification. Between the two the item is unjudged: a near miss is not a claim that
            the capability is absent, and this page will not manufacture one.
          </p>
        </section>

        <section aria-labelledby="items-heading" className="mt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="items-heading" className="text-base font-semibold">
              Items
            </h2>
            <p className="text-sm text-muted-foreground">
              {askable.length} of {all.length} askable
            </p>
          </div>
          <nav aria-label="Choose a news item" className="mt-3 flex flex-wrap gap-2">
            {all.map((item) => {
              const usable = askable.some((entry) => entry.id === item.id);
              const active = chosen?.id === item.id;
              return usable ? (
                <Link
                  key={item.id}
                  href={`/drills/news?item=${item.id}`}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                      : "rounded-chip border border-border bg-background px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }
                >
                  {item.title}
                </Link>
              ) : (
                <span
                  key={item.id}
                  className="rounded-chip border border-dashed border-border px-3 py-1.5 text-sm text-muted-foreground"
                  title="This item cannot supply a full sample, so it is not asked"
                >
                  {item.title} · not askable
                </span>
              );
            })}
          </nav>
        </section>

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Practise
          </h2>
          {chosen ? (
            <NewsDrill item={chosen} />
          ) : (
            <p className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
              No news item can supply a full sample of twenty characters and ten compounds. The
              reason is in the item report, not in a paragraph that drifts out of date.
            </p>
          )}
        </section>

        <section aria-labelledby="report-heading" className="mt-8">
          <h2 id="report-heading" className="text-base font-semibold">
            Item report
          </h2>
          <table className="mt-2 w-full text-left text-xs">
            <thead className="text-muted-foreground">
              <tr>
                <th scope="col" className="py-1 pr-2 font-medium">
                  Item
                </th>
                <th scope="col" className="py-1 pr-2 font-medium">
                  Characters
                </th>
                <th scope="col" className="py-1 pr-2 font-medium">
                  Distinct
                </th>
                <th scope="col" className="py-1 pr-2 font-medium">
                  Askable
                </th>
                <th scope="col" className="py-1 font-medium">
                  Sample
                </th>
              </tr>
            </thead>
            <tbody>
              {all.map((item) => (
                <tr key={item.id} className="border-t border-border">
                  <td className="py-1 pr-2">{item.id}</td>
                  <td className="py-1 pr-2 tabular-nums">{item.characters}</td>
                  <td className="py-1 pr-2 tabular-nums">{item.distinct}</td>
                  <td className="py-1 pr-2 tabular-nums">{item.askable}</td>
                  <td className="py-1 tabular-nums">
                    {item.chars.length} + {item.words.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="evidence-heading" className="mt-8 border-t border-border pt-4">
          <h2 id="evidence-heading" className="text-sm font-semibold">
            What gets recorded
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Each answer appends one row with{" "}
            <code className="break-words">
              kind: &quot;reading&quot;, point: &quot;{NEWS_POINT}&quot;, exerciseId:
              &quot;{"{item}.c.{n}"}&quot; or &quot;{"{item}.w.{n}"}&quot;
            </code>
            . The evidence rule takes the first answer to each question, so a second sitting cannot
            improve the record. Nothing is sent to a server.
          </p>
        </section>
      </div>
    </main>
  );
}
