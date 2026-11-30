import assert from "node:assert/strict";
import { describe, it } from "node:test";

import nextConfig from "../../next.config.mjs";

/**
 * Serverless function bundles must not carry the static clips.
 *
 * `public/audio` is 16,178 files and 246 MB. Nothing reads those bytes from a
 * function in production — `lib/content/load.ts` only asks `localClipExists`
 * for a clip when `preferLocal` is set, and that is `NODE_ENV !== "production"`.
 * But the check is `statSync(path.join(cwd, "public", pathname))`, a dynamic
 * path, so Next's file tracer cannot resolve it and pulls the whole directory
 * into every function that imports the content loader. That is what happened:
 * 44 of 98 functions reached ~264 MB, over Vercel's 250 MB uncompressed
 * function limit, so every deployment failed at "Deploying outputs" after a
 * green build, and production stayed on an old artifact.
 *
 * The clips stay in the deployment as static files; this only keeps the bytes
 * out of the function bundles. Removing the exclusion is what this test is for.
 */

function patterns(record: Record<string, string[]> | undefined): string[] {
  return Object.values(record ?? {}).flat();
}

function normalise(pattern: string): string {
  return pattern.replace(/^\.\//, "");
}

describe("deployment function bundles", () => {
  it("excludes public/audio from every traced function", () => {
    const excludes = nextConfig.outputFileTracingExcludes as
      | Record<string, string[]>
      | undefined;

    assert.ok(excludes, "next.config.mjs must set outputFileTracingExcludes");
    assert.ok(
      Object.keys(excludes).includes("/**/*"),
      "the exclusion must apply to every route, not a subset",
    );

    const audio = patterns(excludes)
      .map(normalise)
      .filter((pattern) => pattern.startsWith("public/audio/"));
    assert.ok(
      audio.length > 0,
      "public/audio must be excluded from function tracing, or every function ships 246 MB of clips",
    );
  });

  it("never traces public/audio back into a function", () => {
    const includes = nextConfig.outputFileTracingIncludes as
      | Record<string, string[]>
      | undefined;

    const audio = patterns(includes)
      .map(normalise)
      .filter((pattern) => pattern.startsWith("public/"));
    assert.deepEqual(audio, [], "public/ is served statically and must not be traced");
  });
});
