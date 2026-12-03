import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * Progress is local-first, and that is now executable.
 *
 * The lesson bug is the reason this file exists: `components/lesson-content.tsx`
 * wrote completion only to `user_progress`, so a signed-out or offline learner
 * lost a finished lesson. `lib/product/free-forever.test.ts` was green
 * throughout, because its progress check was two `assert.match` calls against
 * two known modules. Nothing looked at the surfaces that write to the server.
 *
 * Three rules, each one a failure the audit actually found:
 *
 *  1. Every browser progress key is declared in `FAMILIES` (or in the small
 *     ephemeral list). A new `dao.*` store cannot appear without saying which
 *     module owns it and which function writes it.
 *  2. Every family has a module that both reads and writes its key, and its
 *     declared writer is called from at least one learner surface. A local
 *     module that no surface uses is not progress.
 *  3. A learner-facing file that writes a server progress table must call its
 *     family's local writer *before* the table write. This is the generic rule
 *     that would have caught the lesson page, and it does not depend on the
 *     registry knowing about that page in advance.
 *
 * The negative tests below feed planted sources to the same analyser. A gate
 * that cannot fail is worse than no gate: it buys confidence it has not earned.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

interface Family {
  id: string;
  /** The exact `dao.*` storage key. */
  key: string;
  /** Module that owns reading and writing the store. */
  module: string;
  /** Module that declares the key, when it is shared with the store module. */
  keyModule?: string;
  /** Function a surface calls to record the family. */
  writer: string;
  /**
   * Additional local entry points that are allowed to represent the same
   * family on a surface. The signed-in review surface calls
   * `mirrorReviewAnswer`, which writes `dao.review.v1` through the module.
   */
  altWriters?: string[];
  /** Function that restores it on load. */
  reader: string;
  /** Server tables this family's local write must precede. */
  serverTables?: string[];
  /** Endpoints whose call must come after `writer` in the same surface. */
  orderedEndpoints?: string[];
}

const FAMILIES: Family[] = [
  {
    id: "radical stories",
    key: "dao.radical-stories.v1",
    module: "lib/practice/local-stories.ts",
    writer: "saveStory",
    reader: "storyFor",
  },
  {
    id: "completed units",
    key: "dao.units.v1",
    module: "lib/hsk/local-progress.ts",
    writer: "markUnitComplete",
    reader: "readCompletedUnits",
  },
  {
    id: "unit completion times",
    key: "dao.units-at.v1",
    module: "lib/session/unit-clock.ts",
    writer: "recordUnitCompletion",
    reader: "readUnitCompletionTimes",
  },
  {
    id: "legacy lesson completion and attempts",
    key: "dao.lessons.v1",
    module: "lib/lessons/local-progress.ts",
    writer: "markLessonComplete",
    reader: "readLocalLesson",
    serverTables: ["user_progress"],
  },
  {
    id: "spaced review cards",
    key: "dao.review.v1",
    module: "lib/review/local.ts",
    writer: "writeLocalReviewCards",
    altWriters: ["mirrorReviewAnswer"],
    reader: "readLocalReviewCards",
    orderedEndpoints: ["/api/review/answer"],
  },
  {
    id: "practice attempts and atlas signals",
    key: "dao.practice.v1",
    module: "lib/drills/local-log.ts",
    writer: "recordPracticeAttempt",
    reader: "readPracticeLog",
  },
  {
    id: "daily session and history",
    key: "dao.session.v1",
    module: "lib/session/store.ts",
    keyModule: "lib/session/model.ts",
    writer: "saveCurrent",
    reader: "readState",
  },
  {
    id: "exam sitting",
    key: "dao.exam.session.v1",
    module: "lib/exam/session.ts",
    writer: "writeSession",
    reader: "readSession",
  },
  {
    id: "exam attempts",
    key: "dao.exam.attempts.v1",
    module: "lib/exam/attempts.ts",
    writer: "recordAttempt",
    reader: "readAttempts",
  },
  {
    id: "speaking attempts",
    key: "dao.speaking.attempts.v1",
    module: "lib/speaking/attempts.ts",
    writer: "recordSpeakingAttempt",
    reader: "readSpeakingAttempts",
  },
  {
    id: "speaking repair note",
    key: "dao.speaking.repair.v1",
    module: "lib/speaking/repair.ts",
    writer: "saveSpeakingRepair",
    reader: "readSpeakingRepair",
  },
  {
    // One entry per completed speaking loop, so a character missed in two
    // loops can be named. Not evidence: `measureMilestones` never reads it.
    id: "speaking loop sessions",
    key: "dao.speaking.sessions.v1",
    module: "lib/speaking/session-log.ts",
    writer: "appendSpeakingSession",
    reader: "readSpeakingSessions",
  },
  {
    id: "teacher reviews",
    key: "dao.speaking.reviews.v1",
    module: "lib/speaking/reviews.ts",
    writer: "saveTeacherReview",
    reader: "readTeacherReviews",
  },
  {
    id: "handwriting progress",
    key: "dao.writing.v1",
    module: "lib/writing/curriculum.ts",
    writer: "saveWritingProgress",
    reader: "readWritingProgress",
  },
  {
    id: "atlas evidence",
    key: "dao.atlas.evidence.v1",
    module: "lib/atlas/evidence.ts",
    writer: "recordEvidence",
    reader: "readEvidence",
    // When accounts exist, the server holds the resolved position and the
    // browser holds the history. `components/sync/device-sync.tsx` pushes what
    // this store already has; a surface that wrote `atlas_evidence` directly
    // would be a cloud-only family and is a violation.
    serverTables: ["atlas_evidence"],
  },
  {
    id: "tone calibration",
    key: "dao.tone.calibration.v1",
    module: "lib/pronunciation/calibration.ts",
    writer: "writeVoiceCalibration",
    reader: "readVoiceCalibration",
  },
  {
    id: "placement result",
    key: "dao.placement.v1",
    module: "lib/placement/local.ts",
    writer: "saveStoredPlacement",
    reader: "readStoredPlacement",
  },
  {
    id: "tutor memory",
    key: "dao:tutor-attempts:v1",
    module: "lib/tutors/local-memory.ts",
    writer: "saveAttempt",
    reader: "loadMemory",
  },
  {
    id: "radical practice and XP",
    key: "dao.radicals.v1",
    module: "lib/practice/local-progress.ts",
    writer: "recordRadicalAnswer",
    reader: "readLocalRadicals",
    serverTables: ["user_radical_progress", "user_game_progress", "practice_sessions"],
  },
];

/**
 * Keys that are not progress. Each must have a reason that would still be true
 * if the learner closed the tab: a theme is a preference, a pending email is
 * cleared, and a feedback report is a message to the team rather than a record
 * of work done.
 */
const EPHEMERAL: Record<string, string> = {
  "dao.auth.pending-email": "one pending sign-up address; consumed or cleared, never learner progress",
  "dao.theme.v1": "a display preference, not work",
  "dao.feedback.reports.v1": "local copies of reports the learner is about to send; not a learning record",
  "dao.speaking.latency.v1":
    "how fast replies arrived on this device, kept so the loop can show its own first-token p95; a diagnostic, safe to lose, and never used to grade anything",
};

const SERVER_PROGRESS_TABLES = [
  "atlas_evidence",
  "user_progress",
  "practice_sessions",
  "user_radical_progress",
  "user_game_progress",
  "user_achievements",
  "hsk_item_progress",
  "hsk_lesson_sessions",
  "conversation_sessions",
];

/** A conversation transcript is account history, not a progress record. */
const ACCOUNT_ONLY_TABLES = new Set(["conversation_sessions"]);

/** The one intentional cloud write surface, for the same reason. */
const CLOUD_ONLY_ALLOWED = new Set(["components/conversation-interface.tsx"]);

/**
 * Server components cannot read localStorage, so an empty account queue is
 * seeded on the server. That creates `new` rows; it does not record an answer.
 * The answer path is `ReviewSession`, which is local-first.
 */
const SERVER_SEED_ALLOWED = new Set(["app/(app)/review/page.tsx"]);

const SCAN_ROOTS = ["app", "components", "lib"];

interface SourceFile {
  path: string;
  text: string;
}

function walk(dir: string, found: SourceFile[] = []): SourceFile[] {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      walk(relative, found);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
      found.push({ path: relative, text: readFileSync(join(ROOT, relative), "utf8") });
    }
  }
  return found;
}

function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const FILES: SourceFile[] = SCAN_ROOTS.flatMap((root) => walk(root));
const BY_PATH = new Map(FILES.map((file) => [file.path, file] as const));

/** Every storage key the source actually mentions. */
export function discoverKeys(files: ReadonlyArray<SourceFile>): Set<string> {
  const keys = new Set<string>();
  const patterns = [
    /(?:const|export const)\s+[A-Z0-9_]*KEY[A-Z0-9_]*\s*=\s*["'`](dao[.:][^"'`]+)["'`]/g,
    /localStorage\.(?:getItem|setItem|removeItem)\(\s*["'`](dao[.:][^"'`]+)["'`]/g,
  ];
  for (const file of files) {
    const text = withoutComments(file.text);
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) keys.add(match[1]!);
    }
  }
  return keys;
}

/** Files that call a writer, so the local path is actually connected. */
export function callersOf(files: ReadonlyArray<SourceFile>, writer: string): SourceFile[] {
  const call = new RegExp(`\\b${writer}\\s*\\(`);
  return files.filter(
    (file) =>
      (file.path.startsWith("app/") || file.path.startsWith("components/")) &&
      call.test(withoutComments(file.text)),
  );
}

/** The earliest call to any function that writes this family locally. */
function localWriteIndex(text: string, family: Family): number {
  const candidates = [family.writer, ...(family.altWriters ?? [])].map((name) =>
    text.indexOf(`${name}(`),
  );
  const found = candidates.filter((index) => index !== -1);
  return found.length === 0 ? -1 : Math.min(...found);
}

function localWriterNames(family: Family): string {
  return [family.writer, ...(family.altWriters ?? [])].join(" or ");
}

/**
 * The generic local-before-cloud rule.
 *
 * `path` is included so a violation names the file. `writer` is the family's
 * local entry point. A file with no write to one of the mapped tables is not a
 * violation: reading the account is exactly what a cross-device copy is for.
 */
export function auditLocalFirst(
  files: ReadonlyArray<SourceFile>,
  families: ReadonlyArray<Family> = FAMILIES,
): string[] {
  const violations: string[] = [];

  for (const file of files) {
    if (!file.path.startsWith("app/") && !file.path.startsWith("components/")) continue;
    if (file.path.startsWith("app/api/")) continue;
    if (file.path.startsWith("app/auth/") || file.path.startsWith("components/auth/")) continue;
    if (CLOUD_ONLY_ALLOWED.has(file.path)) continue;

    const text = withoutComments(file.text);

    // A write to a progress table that no family claims is a cloud-only
    // family that escaped the registry. This is the rule that catches a new
    // surface before anyone remembers to add it here.
    const mappedTables = new Set(families.flatMap((family) => family.serverTables ?? []));
    for (const table of SERVER_PROGRESS_TABLES) {
      if (mappedTables.has(table)) continue;
      if (ACCOUNT_ONLY_TABLES.has(table)) continue;
      if (SERVER_SEED_ALLOWED.has(file.path)) continue;
      if (new RegExp(`\\.from\\(\\s*["'\`]${table}["'\`]\\s*\\)[\\s\\S]{0,240}?\\.(?:insert|upsert|update)\\(`).test(text)) {
        violations.push(`${file.path} writes ${table}, which no progress family declares`);
      }
    }

    for (const family of families) {
      const names = localWriterNames(family);
      for (const table of family.serverTables ?? []) {
        const write = new RegExp(
          `\\.from\\(\\s*["'\`]${table}["'\`]\\s*\\)[\\s\\S]{0,240}?\\.(?:insert|upsert|update)\\(`,
        ).exec(text);
        if (!write) continue;

        const localAt = localWriteIndex(text, family);
        if (localAt === -1) {
          violations.push(
            `${file.path} writes ${table} without calling ${names}: ${family.id} is cloud-only here`,
          );
        } else if (localAt > write.index) {
          violations.push(
            `${file.path} calls ${names} after it writes ${table}: the local record must be written first`,
          );
        }
      }

      for (const endpoint of family.orderedEndpoints ?? []) {
        const call = text.indexOf(`"${endpoint}"`);
        if (call === -1) continue;
        const localAt = localWriteIndex(text, family);
        if (localAt === -1) {
          violations.push(
            `${file.path} calls ${endpoint} without ${names}: ${family.id} is cloud-only here`,
          );
        } else if (localAt > call) {
          violations.push(
            `${file.path} calls ${names} after ${endpoint}: the local record must be written first`,
          );
        }
      }
    }
  }

  return violations;
}

describe("every browser progress key is declared", () => {
  it("has no undeclared dao.* storage key", () => {
    const declared = new Set([...FAMILIES.map((family) => family.key), ...Object.keys(EPHEMERAL)]);
    const undeclared = [...discoverKeys(FILES)].filter((key) => !declared.has(key)).sort();
    assert.deepEqual(
      undeclared,
      [],
      "A new dao.* store appeared without a family declaration. Add it to FAMILIES (with its writer and reader) or to EPHEMERAL with a reason.",
    );
  });

  it("keeps the declarations honest", () => {
    const found = discoverKeys(FILES);
    const stale = FAMILIES.map((family) => family.key).filter((key) => !found.has(key));
    assert.deepEqual(stale, [], "A declared family's key no longer exists in the source; remove it");
  });

  it("does not let a non-progress key hide without a reason", () => {
    for (const [key, reason] of Object.entries(EPHEMERAL)) {
      assert.ok(reason.length > 20, `${key} needs a real reason, not a label`);
    }
  });
});

describe("every family has a local read and write", () => {
  for (const family of FAMILIES) {
    it(`${family.id} writes and restores its own store`, () => {
      const module = BY_PATH.get(family.module);
      assert.ok(module, `${family.module} is missing`);
      const text = withoutComments(module.text);
      const keySource = BY_PATH.get(family.keyModule ?? family.module);
      assert.ok(keySource, `${family.keyModule ?? family.module} is missing`);

      assert.ok(
        withoutComments(keySource.text).includes(`"${family.key}"`),
        `${family.keyModule ?? family.module} does not contain ${family.key}`,
      );
      assert.match(text, new RegExp(`\\b${family.writer}\\s*\\(`), `${family.module} has no ${family.writer}`);
      assert.match(text, new RegExp(`\\b${family.reader}\\s*\\(`), `${family.module} has no ${family.reader}`);
      assert.match(
        text,
        /\.setItem\(|setItem\(/,
        `${family.module} never writes to storage; a read-only family is not progress`,
      );
      assert.match(
        text,
        /\.getItem\(|getItem\(/,
        `${family.module} never reads storage, so a reload cannot restore it`,
      );
    });

    it(`${family.id} is connected to a learner surface`, () => {
      const callers = callersOf(FILES, family.writer);
      assert.ok(
        callers.length > 0,
        `${family.writer} is exported but no learner surface calls it; the local path is orphaned`,
      );
    });
  }
});

describe("local is written before the account copy", () => {
  it("has no cloud-first progress surface", () => {
    assert.deepEqual(auditLocalFirst(FILES), []);
  });
});

describe("the gate can fail", () => {
  const cloudOnly: SourceFile = {
    path: "components/planted-cloud-only.tsx",
    text: `
      "use client";
      export function Planted() {
        return null;
      }
      async function complete() {
        await supabase.from("user_progress").upsert({ completed: true });
      }
    `,
  };

  const localAfterCloud: SourceFile = {
    path: "components/planted-out-of-order.tsx",
    text: `
      async function complete() {
        await supabase.from("user_progress").upsert({ completed: true });
        markLessonComplete("lesson-1");
      }
    `,
  };

  const localFirst: SourceFile = {
    path: "components/planted-local-first.tsx",
    text: `
      async function complete() {
        markLessonComplete("lesson-1");
        await supabase.from("user_progress").upsert({ completed: true });
      }
    `,
  };

  it("catches a planted cloud-only module with no local writer", () => {
    assert.deepEqual(auditLocalFirst([cloudOnly]), [
      "components/planted-cloud-only.tsx writes user_progress without calling markLessonComplete: legacy lesson completion and attempts is cloud-only here",
    ]);
  });

  it("catches a local writer that runs after the server write", () => {
    const violations = auditLocalFirst([localAfterCloud]);
    assert.equal(violations.length, 1);
    assert.match(violations[0]!, /local record must be written first/);
  });

  it("passes the same code when the local write comes first", () => {
    assert.deepEqual(auditLocalFirst([localFirst]), []);
  });

  it("catches an undeclared dao key", () => {
    const planted: SourceFile = {
      path: "lib/planted.ts",
      text: `export const PLANTED_KEY = "dao.planted.v1";\nexport function read() { return localStorage.getItem("dao.planted.v1"); }`,
    };
    assert.deepEqual([...discoverKeys([planted])], ["dao.planted.v1"]);
  });
});
