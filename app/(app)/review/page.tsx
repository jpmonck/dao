import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { LocalReviewSession } from "@/components/review/LocalReviewSession";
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
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Review",
};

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

/**
 * A signed-in learner whose account queue cannot be read.
 *
 * The old page printed the SQL file name at the learner — an infrastructure
 * instruction in the product, with no way to review in the meantime. The deck
 * in this browser is a real queue and it is already the record that survives
 * a refused request (`lib/review/device.ts`), so the session continues here and
 * says so in one sentence. The table name goes to the server log, not the page.
 */
function AccountQueueUnavailable() {
  return (
    <Shell>
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Reviewing in this browser</h2>
        </CardHeader>
        <CardContent className="space-y-4">
          <p role="status" className="text-sm leading-relaxed text-muted-foreground">
            The account queue could not be read just now. This is the copy saved
            in this browser, so the session can go ahead. Nothing you answer is
            lost, and the queue will pick it up again when the account copy is
            reachable.
          </p>
          <LocalReviewSession />
        </CardContent>
      </Card>
    </Shell>
  );
}

function BrowserReview({ configured }: { configured: boolean }) {
  return (
    <Shell>
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Review in this browser</h2>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            A real spaced-review queue, scheduled and stored on this device. It
            starts from your placement result. No account required, and the
            schedule never leaves this device.
          </p>
          <LocalReviewSession />
          <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
            {configured ? (
              <>
                An account adds sync across devices and a shared due count.{" "}
                <Link href="/auth/login?next=/review" className="font-medium text-primary underline underline-offset-4">
                  Sign in
                </Link>
                .
              </>
            ) : (
              "Account sync is not configured in this deployment, so browser review is the only queue."
            )}
          </p>
        </CardContent>
      </Card>
    </Shell>
  );
}

export default async function ReviewPage() {
  if (!supabaseConfigured()) {
    return <BrowserReview configured={false} />;
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) {
    return <BrowserReview configured />;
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
    console.error("[review] account queue unreadable, using the device deck:", error.message);
    return <AccountQueueUnavailable />;
  }

  let rows = (data ?? []) as ProgressRow[];

  const { count, error: countError } = await supabase
    .from("hsk_item_progress")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);

  if (countError) {
    console.error("[review] account queue count failed, using the device deck:", countError.message);
    return <AccountQueueUnavailable />;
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
        console.error("[review] could not seed the account queue, using the device deck:", seedError.message);
        return <AccountQueueUnavailable />;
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
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="mb-6 space-y-2">
          <nav aria-label="Breadcrumb">
            <Link
              href="/"
              className="rounded-chip text-sm text-muted-foreground underline-offset-4 hover:underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Home
            </Link>
          </nav>
          <h1 className="font-display text-display">
            Review
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Spaced retrieval of HSK words and characters. Rate each card
            honestly; the scheduler decides when it comes back.
          </p>
        </header>
        {children}
      </div>
    </div>
  );
}

