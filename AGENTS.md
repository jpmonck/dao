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
