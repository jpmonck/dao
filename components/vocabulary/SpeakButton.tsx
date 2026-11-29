"use client";

import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";

interface SpeakButtonProps {
  text: string;
  /** Slow down for learners; 0.85 is the app-wide default. */
  rate?: number;
  label?: string;
  className?: string;
}

/**
 * Small browser-TTS button for a single word or sentence. It prefers an
 * installed Mandarin voice and never pretends an utterance succeeded.
 */
export function SpeakButton({ text, rate = 0.85, label, className }: SpeakButtonProps) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

  const mandarin = voices.find((voice) => voice.lang.toLowerCase().startsWith("zh"));

  function speak() {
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
  }

  return (
    <span className={className}>
      <button
        type="button"
        onClick={speak}
        aria-label={label ?? `Hear ${text}`}
        className="inline-flex items-center gap-1.5 rounded-chip border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
        {speaking ? "Speaking…" : "Listen"}
      </button>
      {voices.length > 0 && !mandarin ? (
        <span className="ml-2 text-xs text-muted-foreground">
          No Mandarin voice installed in this browser.
        </span>
      ) : null}
    </span>
  );
}
