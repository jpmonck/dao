/**
 * Is there an account system at all?
 *
 * Dao is free forever and every lesson is readable without an account. Supabase
 * exists to carry progress between devices, not to unlock content, so a page
 * must be able to answer "is auth even installed?" without throwing. On a fresh
 * clone, a CI preview, or a deployment that deliberately omits Supabase, the
 * answer is no, and the page keeps working.
 *
 * The answer is also the source of truth for the client factories: they ask
 * this module for the credentials, and when it says null they return null (or a
 * disabled stand-in) instead of handing `undefined` to `createClient`, which is
 * what used to throw a 500 from the root layout on every route.
 */

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

/**
 * Values a half-configured checkout tends to carry. A URL of `undefined` is not
 * a missing variable to `createBrowserClient`; it is a malformed one, and it
 * throws. Treat the usual placeholders as absent so the signed-out product
 * still works.
 */
const PLACEHOLDERS = new Set([
  "undefined",
  "null",
  "none",
  "your-project-url",
  "your-project-url.supabase.co",
  "https://your-project.supabase.co",
  "your-anon-key",
  "your-supabase-anon-key",
  "anon-key",
]);

function usableUrl(value: string | undefined): string | null {
  const url = value?.trim();
  if (!url) return null;
  if (PLACEHOLDERS.has(url.toLowerCase())) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

function usableKey(value: string | undefined): string | null {
  const key = value?.trim();
  if (!key) return null;
  if (PLACEHOLDERS.has(key.toLowerCase())) return null;
  // Supabase keys are JWTs or `sb_publishable_…` tokens. Anything much shorter
  // is a placeholder, not a key, and Supabase would reject it later anyway.
  if (key.length < 20) return null;
  return key;
}

/**
 * The credentials for this deployment, or null when the account system is not
 * configured. Never throws: absence of an auth provider is a normal state.
 *
 * Read with dot access on purpose — Next.js inlines `process.env.NEXT_PUBLIC_*`
 * at build time only in that form.
 */
export function readSupabaseConfig(): SupabaseConfig | null {
  const url = usableUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = usableKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function supabaseConfigured(): boolean {
  return readSupabaseConfig() !== null;
}
