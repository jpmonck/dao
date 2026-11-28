/**
 * One-shot credential check: synthesise two characters and report the byte
 * count. Never prints the key, and redacts long hex runs from provider errors
 * in case a body echoes it.
 *
 *   pnpm audio:check
 */
import fs from "node:fs";
import path from "node:path";

import { azureProvider, voiceFor } from "@/lib/audio/tts";

/** Scripts do not get Next's automatic .env loading. */
for (const name of [".env.local", ".env"]) {
  const file = path.join(process.cwd(), name);
  if (!fs.existsSync(file)) continue;
  try {
    process.loadEnvFile(file);
    break;
  } catch {
    // Fall back to the ambient environment.
  }
}

async function main(): Promise<void> {
  const result = await azureProvider().synthesize({
    text: "你好",
    lang: "zh",
    voice: voiceFor("narrator", "zh"),
    format: "mp3",
  });
  console.log(`ok: ${result.audio.byteLength} bytes from ${result.provider} (${result.voice})`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`failed: ${message.replace(/[0-9a-fA-F]{20,}/g, "<redacted>").slice(0, 500)}`);
  process.exitCode = 1;
});
