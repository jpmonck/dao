import { readFileSync } from "node:fs"
import { join } from "node:path"

interface GrammarPoint {
  id: string
  title: string
  explanation: string | null
}

interface EnrichmentEntry {
  title_en: string
  pattern: string
  explanation: string
  example_en: string
}

const REQUIRED_FIELDS: (keyof EnrichmentEntry)[] = [
  "title_en",
  "pattern",
  "explanation",
  "example_en",
]

const root = process.cwd()
const grammar = JSON.parse(
  readFileSync(join(root, "content/generated/grammar.json"), "utf8"),
) as GrammarPoint[]
const enrichment = JSON.parse(
  readFileSync(join(root, "content/vendor/grammar-enrichment.json"), "utf8"),
) as Record<string, EnrichmentEntry>
const verbose = process.argv.includes("--verbose")

const needsCoverage = grammar.filter((point) => !point.explanation)

const missing: string[] = []
for (const point of needsCoverage) {
  const entry = enrichment[point.id]
  if (
    !entry ||
    REQUIRED_FIELDS.some(
      (field) =>
        typeof entry[field] !== "string" || entry[field].trim().length === 0,
    )
  ) {
    missing.push(point.id)
  }
}

const covered = needsCoverage.length - missing.length
const entries = Object.entries(enrichment)

const tooLong = entries
  .filter(([, entry]) => entry.explanation.trim().length > 160)
  .map(([id]) => id)
const gloss = entries
  .filter(([, entry]) => entry.example_en.trim().startsWith("[gloss]"))
  .map(([id]) => id)
const dashPattern = entries
  .filter(([, entry]) => entry.pattern.trim() === "-")
  .map(([id]) => id)

console.log(`Total points: ${grammar.length}`)
console.log(`Needing coverage: ${needsCoverage.length}`)
console.log(`Covered: ${covered}/${needsCoverage.length}`)
console.log(
  `Missing ids: ${missing.length === 0 ? "none" : missing.join(", ")}`,
)
console.log(`Explanations over 160 chars: ${tooLong.length}`)
console.log(`Entries starting with [gloss]: ${gloss.length}`)
console.log(`Entries with pattern "-": ${dashPattern.length}`)

if (verbose) {
  const section = (label: string, ids: string[]) => {
    if (ids.length > 0) console.log(`${label}: ${ids.join(", ")}`)
  }
  section("Missing ids (verbose)", missing)
  section("Over 160 chars (verbose)", tooLong)
  section("[gloss] entries (verbose)", gloss)
  section("Pattern \"-\" entries (verbose)", dashPattern)
}

if (missing.length > 0) {
  process.exit(1)
}
