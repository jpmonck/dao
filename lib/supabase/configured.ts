/**
 * Is there an account system at all?
 *
 * Dao is free forever and every lesson is readable without an account. Supabase
 * exists to carry progress between devices, not to unlock content, so a page
 * must be able to answer "is auth even installed?" without throwing. On a fresh
 * clone, a CI preview, or a deployment that deliberately omits Supabase, the
 * answer is no, and the page keeps working.
 */
export function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}
