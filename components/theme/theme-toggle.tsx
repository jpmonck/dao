"use client";

import { useRef, type KeyboardEvent } from "react";
import { Feather, Moon, Sun } from "lucide-react";

import { cn } from "@/lib/utils";
import { THEME_MODES, type ThemeMode } from "./theme-config";
import { useThemeMode } from "./theme-provider";

const OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  Icon: typeof Sun;
}> = [
  { mode: "light", label: "Light", Icon: Sun },
  { mode: "dark", label: "Dark", Icon: Moon },
  { mode: "low-sensory", label: "Low sensory", Icon: Feather },
];

interface ThemeToggleProps {
  /** `nav` is icon-only; `panel` adds labels, a status line and a reset. */
  variant?: "nav" | "panel";
  showLabels?: boolean;
  className?: string;
}

/**
 * Three-way appearance control: light, dark, low-sensory.
 *
 * The selected segment is painted by `html[data-mode]` in styles/theme.css, so
 * the control is visually correct on the very first paint, before hydration.
 * After hydration aria-checked and the keyboard roving tab stop agree with it.
 */
export function ThemeToggle({
  variant = "nav",
  showLabels = variant === "panel",
  className,
}: ThemeToggleProps) {
  const { mode, isExplicit, setMode, followSystem } = useThemeMode();
  const buttons = useRef<Partial<Record<ThemeMode, HTMLButtonElement | null>>>(
    {},
  );

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const current = THEME_MODES.indexOf(mode);
    let next: ThemeMode | undefined;

    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = THEME_MODES[(current + 1) % THEME_MODES.length];
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next =
        THEME_MODES[
          (current - 1 + THEME_MODES.length) % THEME_MODES.length
        ];
    } else if (event.key === "Home") {
      next = THEME_MODES[0];
    } else if (event.key === "End") {
      next = THEME_MODES[THEME_MODES.length - 1];
    }

    if (!next) return;
    event.preventDefault();
    setMode(next);
    buttons.current[next]?.focus();
  }

  const group = (
    <div
      role="radiogroup"
      aria-label="Theme"
      onKeyDown={onKeyDown}
      className={cn(
        "theme-switch",
        variant === "panel" && "theme-switch-panel",
        className,
      )}
    >
      {OPTIONS.map(({ mode: option, label, Icon }) => {
        const selected = mode === option;
        return (
          <button
            key={option}
            ref={(node) => {
              buttons.current[option] = node;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            title={label}
            tabIndex={selected ? 0 : -1}
            data-mode-option={option}
            onClick={() => setMode(option)}
            className="theme-switch-option"
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {showLabels ? <span>{label}</span> : null}
          </button>
        );
      })}
    </div>
  );

  if (variant === "nav") return group;

  return (
    <div className={cn("flex flex-col items-start gap-2", className)}>
      {group}
      <p className="text-xs text-text-muted" aria-live="polite">
        {isExplicit ? "Saved on this device." : "Following your device setting."}
      </p>
      <button
        type="button"
        onClick={followSystem}
        disabled={!isExplicit}
        className="theme-switch-reset"
      >
        {isExplicit ? "Use device setting" : "Using device setting"}
      </button>
    </div>
  );
}
