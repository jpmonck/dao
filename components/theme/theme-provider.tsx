"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  applyThemeMode,
  isThemeMode,
  readStoredThemeMode,
  resolveThemeMode,
  systemThemeMode,
  THEME_STORAGE_KEY,
  type ThemeMode,
} from "./theme-config";

interface ThemeModeContextValue {
  /** The mode currently in effect (an OS value when no explicit choice exists). */
  mode: ThemeMode;
  /** Whether the learner has chosen a mode, as opposed to following the OS. */
  isExplicit: boolean;
  setMode: (mode: ThemeMode) => void;
  /** Drop the stored choice and go back to prefers-color-scheme. */
  followSystem: () => void;
}

const ThemeModeContext = createContext<ThemeModeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Initial state must match the server render; the layout effect below syncs it
  // to whatever the blocking head script already painted. The visible toggle
  // state is also driven by html[data-mode] in CSS, so nothing flashes.
  const [mode, setModeState] = useState<ThemeMode>("light");
  const [isExplicit, setIsExplicit] = useState(false);

  // Re-apply after hydration (and after React's dev-only Strict Mode remount,
  // which resets <html> attributes), then adopt the same value in React.
  useLayoutEffect(() => {
    const stored = readStoredThemeMode();
    const next = stored ?? systemThemeMode();
    setModeState(next);
    setIsExplicit(stored !== null);
    applyThemeMode(next);
  }, []);

  // Follow the OS while the learner has not made an explicit choice.
  useEffect(() => {
    if (isExplicit || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const next = systemThemeMode();
      setModeState(next);
      applyThemeMode(next);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [isExplicit]);

  // Keep tabs in sync. Another tab changing the choice is an explicit choice.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
      const next = resolveThemeMode();
      setModeState(next);
      setIsExplicit(readStoredThemeMode() !== null);
      applyThemeMode(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    if (!isThemeMode(next)) return;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Blocked storage still gets the mode for this tab.
    }
    setModeState(next);
    setIsExplicit(true);
    applyThemeMode(next);
  }, []);

  const followSystem = useCallback(() => {
    try {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
    } catch {
      // Nothing stored; the OS value still applies.
    }
    const next = systemThemeMode();
    setModeState(next);
    setIsExplicit(false);
    applyThemeMode(next);
  }, []);

  const value = useMemo(
    () => ({ mode, isExplicit, setMode, followSystem }),
    [mode, isExplicit, setMode, followSystem],
  );

  return (
    <ThemeModeContext.Provider value={value}>
      {children}
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode(): ThemeModeContextValue {
  const value = useContext(ThemeModeContext);
  if (!value) {
    throw new Error("useThemeMode must be used inside <ThemeProvider>");
  }
  return value;
}
