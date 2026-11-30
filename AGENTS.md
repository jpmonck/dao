<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product stance: free forever, accounts for progress only

Dao is a gift to the planet. Every unit, drill, dialogue, reading, practice
paper, and lesson is free for everyone, permanently. There is no subscription,
no paid tier, no free trial that expires, and no content behind a login.

An account exists for exactly one purpose: carrying progress between devices.
It never unlocks material. Anonymous learners keep real progress in the browser
(`lib/hsk/local-progress.ts`, `lib/review/local.ts`, `dao.*` storage keys), and
that must stay true — "free but useless signed out" is not free.

When you add a feature:

- Content routes render for anonymous readers. Only pages whose entire subject
  is one person's private state (`/dashboard`, `/profile`,
  `/conversation/history`) may redirect to `/auth/login`.
- A `401` from an API is a normal state, not a failure. Say "sign in to carry
  this across devices", never "sign in to continue".
- Never write sales copy: paywall, trial, plan, upgrade, premium, pricing.
- `lib/product/free-forever.test.ts` enforces all three rules above. If it
  fails, the fix is the copy or the gate, not the test.

## Rendering: the same bytes on every machine

A page must render the same string in Node and in the browser, or React throws
away the server's markup. The causes are narrow and they keep recurring, so they
are conventions rather than review notes:

- **Never call `toLocaleString`, `toLocaleDateString` or `toLocaleTimeString`
  with no locale, or with `undefined`.** Those read the *runtime's* default,
  which is Node's on the server and the learner's on the client. Name the locale
  (`"en-US"` for the English UI) at module scope:
  `const dateFormat = new Intl.DateTimeFormat("en-US", { … })`.
  `lib/build/discoverability.test.ts` fails the build on a null-locale call.
- **Never compute a clock in a `useState` initialiser that reaches JSX.** The
  initialiser also runs during SSR, in the server's timezone. Start `null`, read
  the clock in a mount effect, and gate the render on the `ready` flag — see
  `components/study/today-view.tsx`. A clock in event handlers is fine; it never
  runs on the server.
- **A server component renders once.** Its string is serialised, so it cannot
  mismatch — but it is still built in Node's locale, so the same rule applies to
  what it prints.
- Do not reach for `suppressHydrationWarning`. It silences the report and leaves
  the disagreement; find which value differs and make it deterministic.

## Curriculum content is measured, not asserted

The syllabus ratchets in `lib/content/band1-readability.test.ts` and
`lib/reading/library.test.ts` are the definition of "good enough", and they are
raised, never lowered, when new material lands:

- Every unit and graded reading must be readable at its declared band with zero
  forward vocabulary dependencies. Bands 5–7 hold 100%; the low-band floor is
  95%, and nine originals sit between 96% and 98% deliberately.
- **Never file an item at a band it was not written for** to make a gate pass.
  Rewrite the item, or report the shortfall. A misfiled reading is a lie the
  learner pays for in comprehension.
- Audio is part of the content, not an enhancement: `pnpm audio:verify` fails on
  a missing clip, and a missing clip is labelled as missing rather than replaced
  with a browser voice.
