/**
 * Theme resolution shared by the blocking head script and the client provider.
 *
 * Storage follows the app's existing `dao.*` browser conventions (see
 * lib/hsk/local-progress.ts and lib/review/local.ts). The key is versioned so a
 * future migration can read the old value instead of guessing.
 */

export const THEME_STORAGE_KEY = "dao.theme.v1";

export const THEME_MODES = ["light", "dark", "low-sensory"] as const;

export type ThemeMode = (typeof THEME_MODES)[number];

export function isThemeMode(value: unknown): value is ThemeMode {
  return (
    typeof value === "string" &&
    (THEME_MODES as readonly string[]).includes(value)
  );
}

/**
 * Runs synchronously in <head>, before the first paint. Deliberately tiny and
 * dependency-free: no imports, no JSX, one try/catch around blocked storage.
 *
 * Explicit choice wins. Otherwise follow prefers-color-scheme, falling back to
 * light when matchMedia is unavailable.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var r=document.documentElement;var m=null;try{var s=localStorage.getItem("${THEME_STORAGE_KEY}")}catch(e){}if(s==="light"||s==="dark"||s==="low-sensory"){m=s}else{try{m=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){m="light"}}r.dataset.mode=m;r.classList.toggle("dark",m==="dark");r.classList.toggle("low-sensory",m==="low-sensory");r.style.colorScheme=m==="dark"?"dark":"light"}catch(e){}})()`;

export function systemThemeMode(): ThemeMode {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStoredThemeMode(storage?: Storage): ThemeMode | null {
  const store = storageOf(storage);
  if (!store) return null;
  try {
    const value = store.getItem(THEME_STORAGE_KEY);
    return isThemeMode(value) ? value : null;
  } catch {
    return null;
  }
}

export function resolveThemeMode(storage?: Storage): ThemeMode {
  return readStoredThemeMode(storage) ?? systemThemeMode();
}

/** Apply a mode to <html>, exposing it as both a class and data-mode. */
export function applyThemeMode(mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.mode = mode;
  root.classList.toggle("dark", mode === "dark");
  root.classList.toggle("low-sensory", mode === "low-sensory");
  root.style.colorScheme = mode === "dark" ? "dark" : "light";
}
