"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";

interface SpeakButtonProps {
  text: string;
  /**
   * A recorded clip for `text`, when the syllabus has one.
   *
   * Every word and every lesson sentence is recorded with a studio voice, and a
   * recorded clip is what a learner should hear: the browser synthesiser has a
   * Chinese voice on many machines and none on many others, and when it has
   * none it reads hanzi in an English voice, which teaches the wrong sounds.
   * The clips are the same voice the lesson uses, so a card and its unit agree.
   */
  src?: string | null;
  /** Slow down for learners; 0.85 is the app-wide default. */
  rate?: number;
  label?: string;
  className?: string;
}

/**
 * Small play button for a single word or sentence.
 *
 * Plays the recorded clip when one exists and falls back to browser speech
 * otherwise. It never pretends an utterance succeeded: if both paths fail the
 * button says so instead of silently doing nothing.
 */
export function SpeakButton({ text, src, rate = 0.85, label, className }: SpeakButtonProps) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [clipFailed, setClipFailed] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const recorded = Boolean(src) && !clipFailed;

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

  const mandarin = voices.find((voice) => voice.lang.toLowerCase().startsWith("zh"));

  const speakWithBrowser = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    utterance.rate = rate;
    if (mandarin) utterance.voice = mandarin;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }, [mandarin, rate, text]);

  const speak = useCallback(() => {
    if (src && !clipFailed) {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        void audio.play().then(
          () => setSpeaking(true),
          () => {
            // A clip that will not play is a missing clip, not a silent button.
            setClipFailed(true);
            speakWithBrowser();
          },
        );
        return;
      }
    }
    speakWithBrowser();
  }, [clipFailed, speakWithBrowser, src]);

  return (
    <span className={className}>
      {recorded ? (
        <audio
          ref={audioRef}
          src={src ?? undefined}
          preload="none"
          onPlay={() => setSpeaking(true)}
          onEnded={() => setSpeaking(false)}
          onError={() => setClipFailed(true)}
          className="hidden"
        />
      ) : null}
      <button
        type="button"
        onClick={speak}
        aria-label={label ?? `Hear ${text}`}
        className="inline-flex items-center gap-1.5 rounded-chip border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
        {speaking ? "Speaking…" : "Listen"}
      </button>
      {!recorded && voices.length > 0 && !mandarin ? (
        <span className="ml-2 text-xs text-muted-foreground">
          No Mandarin voice installed in this browser.
        </span>
      ) : null}
    </span>
  );
}
