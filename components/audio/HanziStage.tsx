"use client";

import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toneTemplate, type AudioSegment } from "@/lib/audio/types";
import { ToneContour } from "./ToneContour";

export interface HanziStageProps {
  segment: AudioSegment | null;
  showPinyin?: boolean;
  showEnglish?: boolean;
  className?: string;
}

/**
 * The primary visual cue for the active segment: a scene title, a hanzi with
 * pinyin and gloss, or a tone trial with its contour.
 */
export function HanziStage({
  segment,
  showPinyin = true,
  showEnglish = true,
  className,
}: HanziStageProps) {
  const cue = segment?.display ?? null;
  const segmentKey = segment?.id ?? "empty";
  const [revealState, setRevealState] = useState<{
    key: string | null;
    revealed: boolean;
  }>({ key: null, revealed: false });

  const locked = cue?.showAnswer === false;
  const revealed =
    !locked || (revealState.key === segmentKey && revealState.revealed);

  const hanzi = cue?.hanzi ?? cue?.character ?? "";
  const showPinyinLine = Boolean(cue?.pinyin) && showPinyin && revealed;
  const showGlossLine = Boolean(cue?.gloss) && showEnglish && revealed;

  const kind =
    cue?.kind ??
    (segment?.kind === "scene" ? "scene" : hanzi ? "word" : "none");

  const contourTone = cue?.tone ?? segment?.expect?.tone;
  const contourPoints =
    segment?.toneTemplate ??
    (contourTone !== undefined ? toneTemplate(contourTone) : undefined);

  const revealControl =
    locked && !revealed ? (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-1 shadow-none"
        onClick={() => setRevealState({ key: segmentKey, revealed: true })}
      >
        <Eye aria-hidden="true" />
        Tap to reveal
      </Button>
    ) : null;

  let content: ReactNode;

  if (!segment) {
    content = (
      <p className="max-w-prose text-sm text-muted-foreground">
        Ready when you are.
      </p>
    );
  } else if (kind === "scene" || (kind === "summary" && cue?.scene)) {
    const sceneTitle =
      cue?.scene ??
      cue?.hanzi ??
      segment.prompt ??
      segment.speak?.text ??
      "Ready when you are.";
    content = (
      <div className="space-y-2">
        <h2 className="text-balance text-2xl font-semibold text-foreground dark:text-slate-100 sm:text-3xl">
          {sceneTitle}
        </h2>
        {cue?.hint ? (
          <p className="mx-auto max-w-prose text-sm text-muted-foreground">
            {cue.hint}
          </p>
        ) : segment.prompt && segment.prompt !== sceneTitle ? (
          <p className="mx-auto max-w-prose text-sm text-muted-foreground">
            {segment.prompt}
          </p>
        ) : null}
      </div>
    );
  } else if (kind === "tone") {
    content = (
      <div className="flex w-full flex-col items-center gap-2">
        {showPinyinLine ? (
          <p
            lang="zh-Latn"
            className="text-base tracking-wide text-muted-foreground sm:text-lg"
          >
            {cue?.pinyin}
          </p>
        ) : null}
        <p
          lang="zh-CN"
          className="text-7xl font-medium leading-none text-foreground dark:text-slate-100 sm:text-8xl"
        >
          {cue?.character ?? hanzi}
        </p>
        {revealed && contourPoints && contourPoints.length >= 2 ? (
          <div className="mt-2 w-full max-w-xs">
            <ToneContour
              points={contourPoints}
              tone={contourTone}
              label={cue?.hint}
              active
            />
          </div>
        ) : null}
        {revealControl}
        {showGlossLine ? (
          <p className="max-w-prose text-sm text-muted-foreground">
            {cue?.gloss}
          </p>
        ) : null}
      </div>
    );
  } else if (hanzi) {
    const isLong = hanzi.length > 6;
    content = (
      <div className="flex w-full flex-col items-center gap-2">
        {showPinyinLine ? (
          <p
            lang="zh-Latn"
            className="text-base tracking-wide text-muted-foreground sm:text-lg"
          >
            {cue?.pinyin}
          </p>
        ) : null}
        <p
          lang="zh-CN"
          className={cn(
            "text-balance font-medium leading-tight text-foreground dark:text-slate-100",
            isLong ? "text-3xl sm:text-4xl" : "text-6xl sm:text-7xl",
          )}
        >
          {hanzi}
        </p>
        {revealControl}
        {showGlossLine ? (
          <p className="max-w-prose text-sm text-muted-foreground">
            {cue?.gloss}
          </p>
        ) : null}
      </div>
    );
  } else {
    content = (
      <div className="space-y-2">
        <p className="max-w-prose text-sm text-muted-foreground">
          {segment.prompt ?? segment.speak?.text ?? "Ready when you are."}
        </p>
        {revealControl}
      </div>
    );
  }

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className={cn(
        "rounded-lg border border-border bg-card dark:border-slate-800 dark:bg-slate-900",
        className,
      )}
    >
      <div className="grid min-h-52 place-items-center px-5 py-8 sm:min-h-60">
        <AnimatePresence initial={false}>
          <motion.div
            key={segmentKey}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: "easeOut" }}
            className="col-start-1 row-start-1 flex w-full flex-col items-center justify-center gap-2 text-center"
          >
            {content}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
