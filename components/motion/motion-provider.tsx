"use client";

import { LazyMotion, MotionConfig } from "framer-motion";

/**
 * The animation library, loaded after the page instead of with it.
 *
 * `framer-motion` is ~48 kB gzipped, and every unit page pulled it in for a
 * stroke fade and an audio panel slide. `LazyMotion` keeps the three kilobytes
 * of wiring in the first load and fetches the feature set — animate, exit,
 * variants, the things these components actually use — once the page is
 * interactive.
 *
 * `strict` is the part that matters for maintenance: it rejects `motion.div`
 * inside this tree, so a component that reaches past `m.` fails loudly rather
 * than quietly re-importing the full library.
 */
const loadFeatures = () => import("framer-motion").then((module) => module.domAnimation);

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    /**
     * CSS zeroes transition durations under `prefers-reduced-motion`, but these
     * components animate in JavaScript with per-frame style writes, which no
     * stylesheet can slow down. `reducedMotion="user"` is how the library reads
     * the same setting, so an OS-level request for less motion reaches the
     * transform and layout animations too, not just the CSS ones.
     */
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
