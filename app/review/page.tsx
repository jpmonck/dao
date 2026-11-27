import Link from "next/link";
import type { ReactNode } from "react";

import { ReviewSession } from "@/components/review/ReviewSession";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  getCharacter,
  getUnits,
  getWord,
  getWordsByIds,
} from "@/lib/content/load";
import {
  assembleReviewQueue,
  buildSeedRows,
  itemKindFor,
  PROGRESS_COLUMNS,
  type ProgressRow,
  type ReviewContent,
} from "@/lib/review/session";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const DUE_LIMIT = 40;
const SEED_LIMIT = 12;

function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

function resolveContent(row: ProgressRow): ReviewContent | null {
  const word = getWord(row.item_id);
  if (word) {
    return {
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      gloss: word.meanings[0] ?? "",
      band: word.band,
      unitId: word.unitId,
    };
  }

  if (row.item_kind === "character") {
    const character = getCharacter(row.item_id);
    if (character) {
      return {
        hanzi: character.hanzi,
        pinyin: character.pinyin,
        gloss: "",
        band: character.band,
        unitId: null,
      };
    }
  }

  return null;
}

function seedRowsFor(userId: string, now: Date) {
  const bandOne = getUnits(1);
  const unit = bandOne.find((candidate) => candidate.index === 1) ?? bandOne[0];
  if (!unit) return [];
  return buildSeedRows(
    userId,
    getWordsByIds(unit.wordIds)
      .slice(0, SEED_LIMIT)
      .map((word) => ({ itemId: word.id, kind: itemKindFor(word) })),
    now,
  );
}

export default async function ReviewPage() {
  if (!supabaseConfigured()) {
    return (
      <Shell>
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold">Scheduled review is not available here yet</h2>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed">
            <p>
              Spaced review keeps its schedule in an account, and this deployment
              does not have that database connected. Nothing is lost: the
              account-free drills below still record evidence in this browser
              and feed the daily plan.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link href="/drills/tone" className="rounded-lg bg-primary px-3 py-1.5 font-medium text-primary-foreground">
                Tone drill
              </Link>
              <Link href="/drills/grammar" className="rounded-lg border border-border px-3 py-1.5 font-medium">
                Sentence building
              </Link>
              <Link href="/drills/listening" className="rounded-lg border border-border px-3 py-1.5 font-medium">
                Listening
              </Link>
              <Link href="/placement" className="rounded-lg border border-border px-3 py-1.5 font-medium">
                Placement
              </Link>
            </div>
          </CardContent>
        </Card>
      </Shell>
    );
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) {
    return (
      <Shell>
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold">Review keeps its schedule in an account</h2>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed">
            <p>
              Spaced review needs a place to store due dates, so it asks you to
              sign in. Your placement and drill evidence stay in this browser
              either way.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                href="/auth/login?next=/review"
                className="rounded-lg bg-primary px-3 py-1.5 font-medium text-primary-foreground"
              >
                Sign in
              </Link>
              <Link href="/drills" className="rounded-lg border border-border px-3 py-1.5 font-medium">
                Practice without an account
              </Link>
              <Link href="/plan" className="rounded-lg border border-border px-3 py-1.5 font-medium">
                Today&apos;s plan
              </Link>
            </div>
          </CardContent>
        </Card>
      </Shell>
    );
  }
  const userId = auth.user.id;

  const now = new Date();
  const { data, error } = await supabase
    .from("hsk_item_progress")
    .select(PROGRESS_COLUMNS)
    .eq("user_id", userId)
    .lte("due", now.toISOString())
    .order("due", { ascending: true })
    .limit(DUE_LIMIT);

  if (error) {
    return (
      <Shell>
        <StorageNotice />
      </Shell>
    );
  }

  let rows = (data ?? []) as ProgressRow[];

  const { count, error: countError } = await supabase
    .from("hsk_item_progress")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);

  if (countError) {
    return (
      <Shell>
        <StorageNotice />
      </Shell>
    );
  }

  if (!count) {
    const seedRows = seedRowsFor(userId, now);
    if (seedRows.length > 0) {
      const { error: seedError } = await supabase
        .from("hsk_item_progress")
        .upsert(seedRows, {
          onConflict: "user_id,item_kind,item_id",
          ignoreDuplicates: true,
        });
      if (seedError) {
        return (
          <Shell>
            <StorageNotice />
          </Shell>
        );
      }
      rows = seedRows;
    }
  }

  const { items, summary } = assembleReviewQueue({
    rows,
    resolve: resolveContent,
    limit: DUE_LIMIT,
  });

  return (
    <Shell>
      <p className="mb-4 text-sm text-muted-foreground">
        {summary.total === 0
          ? "No cards are ready."
          : `${summary.total} ${summary.total === 1 ? "card" : "cards"} · about ${summary.estimatedMinutes} ${
              summary.estimatedMinutes === 1 ? "minute" : "minutes"
            }`}
      </p>
      <ReviewSession initialQueue={items} />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="mb-6 space-y-2">
          <nav aria-label="Breadcrumb">
            <Link
              href="/dashboard"
              className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Dashboard
            </Link>
          </nav>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Review
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Spaced retrieval of HSK words and characters. Rate each card
            honestly; the FSRS scheduler chooses the next date.
          </p>
        </header>
        {children}
      </div>
    </main>
  );
}

function StorageNotice() {
  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold">Review storage is not ready</h2>
      </CardHeader>
      <CardContent className="space-y-3 text-sm leading-relaxed">
        <p>
          The review queue could not read{" "}
          <code className="rounded bg-secondary px-1 py-0.5 text-xs">
            public.hsk_item_progress
          </code>
          .
        </p>
        <p className="text-muted-foreground">
          Apply{" "}
          <code className="rounded bg-secondary px-1 py-0.5 text-xs">
            scripts/011_hsk_spine_schema.sql
          </code>{" "}
          to your Supabase project, then reload this page.
        </p>
      </CardContent>
    </Card>
  );
}
