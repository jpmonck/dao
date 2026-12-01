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

/**
 * Browser hardening the host does not provide.
 *
 * There is no Content-Security-Policy here on purpose: Next serialises the
 * RSC payload into inline `<script>` tags and the theme resolver is an inline
 * script before paint, so a policy without a nonce would have to allow
 * `'unsafe-inline'` for scripts — which is the directive's whole value gone.
 * A nonce needs middleware to thread it through every render, and that is a
 * change to take with a measured plan, not as one line in a config file.
 *
 * The rest is worth having now:
 *
 * - `nosniff` stops a browser from re-interpreting a JSON or audio response as
 *   something executable.
 * - `frame-ancestors` via `X-Frame-Options` keeps a practice page out of
 *   somebody else's frame; nothing here is meant to be embedded.
 * - The microphone stays available to this origin because pronunciation and
 *   the speaking loop record in the browser, and is denied to everything else.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_ID: resolveBuildId(),
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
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
  /**
   * The clips are static files. They are served from `public/` by the host and
   * no function reads their bytes: `localClipExists` is the only `fs` call on
   * `public/`, and `lib/content/load.ts` passes `preferLocal` only outside
   * production. But that call takes a dynamic path
   * (`statSync(path.join(cwd, "public", pathname))`), so file tracing cannot
   * resolve it and pulled **all 16,178 clips (246 MB)** into every function
   * that imports the content loader — 44 of 98 functions reached ~264 MB,
   * over Vercel's 250 MB uncompressed function limit, and every deployment
   * failed at "Deploying outputs" after a successful build.
   *
   * Excluding the directory does not remove the clips from the deployment:
   * `public/audio` is still uploaded and served statically. It only keeps the
   * bytes out of the serverless bundles.
   */
  outputFileTracingExcludes: {
    "/**/*": ["./public/audio/**/*"],
  },
}

export default nextConfig
