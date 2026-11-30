import { execSync } from "node:child_process";

/**
 * The identifier a bug report prints. It must be the commit the learner is
 * actually running, not an invented environment variable: use the deploy's
 * commit when the host provides one, otherwise ask git, otherwise say so.
 */

function resolveBuildId() {
  if (process.env.NEXT_PUBLIC_BUILD_ID) return process.env.NEXT_PUBLIC_BUILD_ID;
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_ID: resolveBuildId(),
  },
  images: {
    unoptimized: true,
  },
  /**
   * The HSK spine and the authored dialogues are read from disk at request
   * time (`lib/content/load.ts`, `lib/drills/*`, `lib/content/dialogues.ts`).
   * Those reads build their paths dynamically, so Next's file tracing misses
   * them for some routes: `/api/drills/tone`, `/api/drills/listening`,
   * `/api/placement` and `/api/characters/search` would ship without their
   * data and throw ENOENT on a serverless host. Declare the pack explicitly.
   */
  outputFileTracingIncludes: {
    "/**/*": [
      "./content/generated/**/*.json",
      "./content/dialogues/**/*.json",
      "./content/practice/**/*.json",
    ],
  },
}

export default nextConfig
