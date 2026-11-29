/** @type {import('next').NextConfig} */
const nextConfig = {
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
