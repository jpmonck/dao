"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Mic, Play, Square, Volume2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ShadowButtonProps {
  /** Replays the model segment through the lesson's audio engine. */
  onPlayModel: () => void;
  /** Optional label used for the model replay tooltip. */
  modelLabel?: string;
  /** Disables recording without affecting model playback. */
  disabled?: boolean;
  className?: string;
}

/**
 * Hold-to-record shadowing control. The learner's clip stays in memory only and
 * is revoked when replaced or when the component unmounts.
 */
export function ShadowButton({
  onPlayModel,
  modelLabel,
  disabled = false,
  className,
}: ShadowButtonProps) {
  const [supported, setSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const holdingRef = useRef(false);
  const startingRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const clipUrlRef = useRef<string | null>(null);
  const playerRef = useRef<HTMLAudioElement | null>(null);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const revokeClip = useCallback((url: string | null) => {
    if (!url) return;
    if (typeof URL === "undefined" || typeof URL.revokeObjectURL !== "function") {
      return;
    }
    URL.revokeObjectURL(url);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      return;
    }
    const mediaDevices = navigator.mediaDevices;
    const canRecord =
      Boolean(mediaDevices && typeof mediaDevices.getUserMedia === "function") &&
      typeof MediaRecorder !== "undefined";
    setSupported(canRecord);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      holdingRef.current = false;
      startingRef.current = false;

      const recorder = recorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== "inactive") {
          try {
            recorder.stop();
          } catch {
            // The recorder may already be tearing down.
          }
        }
        recorderRef.current = null;
      }

      stopStream();
      revokeClip(clipUrlRef.current);
      clipUrlRef.current = null;

      const player = playerRef.current;
      if (player) {
        player.pause();
        player.removeAttribute("src");
      }
    };
  }, [revokeClip, stopStream]);

  const startRecording = useCallback(async () => {
    if (disabled || !supported || startingRef.current || recording) return;
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      return;
    }
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") {
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      return;
    }

    startingRef.current = true;
    setError(null);
    revokeClip(clipUrlRef.current);
    clipUrlRef.current = null;
    setClipUrl(null);

    try {
      const stream = await mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current || !holdingRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        startingRef.current = false;
        return;
      }

      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const chunks = chunksRef.current;
        chunksRef.current = [];
        stopStream();
        recorderRef.current = null;

        if (!mountedRef.current) return;
        setRecording(false);

        if (chunks.length === 0) return;
        if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
          return;
        }

        const blob = new Blob(chunks, {
          type: recorder.mimeType || "audio/webm",
        });
        const url = URL.createObjectURL(blob);
        clipUrlRef.current = url;
        setClipUrl(url);
      };

      recorder.onerror = () => {
        stopStream();
        recorderRef.current = null;
        if (mountedRef.current) {
          setRecording(false);
          setError("Recording failed. Try again.");
        }
      };

      recorder.start();
      if (mountedRef.current) {
        setRecording(true);
      }

      // The learner may have released the button while the mic was starting.
      if (!holdingRef.current && recorder.state !== "inactive") {
        recorder.stop();
      }
    } catch {
      stopStream();
      if (mountedRef.current) {
        setRecording(false);
        setError("Microphone unavailable. Check browser permissions.");
      }
    } finally {
      startingRef.current = false;
    }
  }, [disabled, recording, revokeClip, stopStream, supported]);

  const stopRecording = useCallback(() => {
    holdingRef.current = false;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
      return;
    }
    stopStream();
    if (mountedRef.current) {
      setRecording(false);
    }
  }, [stopStream]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    holdingRef.current = true;
    void startRecording();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== " " && event.key !== "Enter") return;
    if (event.repeat) return;
    event.preventDefault();
    holdingRef.current = true;
    void startRecording();
  };

  const handleKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    stopRecording();
  };

  const playClip = useCallback(() => {
    if (!clipUrl) return;
    if (typeof window === "undefined" || typeof Audio === "undefined") return;
    const player = playerRef.current ?? new Audio();
    playerRef.current = player;
    player.src = clipUrl;
    player.currentTime = 0;
    void player.play().catch(() => {
      if (mountedRef.current) {
        setError("Could not play the recording.");
      }
    });
  }, [clipUrl]);

  const canRecord = supported && !disabled;
  const recordTitle = !supported
    ? "Microphone not available in this browser"
    : disabled
      ? "Recording is unavailable for this segment"
      : "Hold to record, then compare with the model";

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <Button
        type="button"
        size="sm"
        variant={recording ? "destructive" : "outline"}
        className="touch-none select-none shadow-none"
        disabled={!canRecord}
        title={recordTitle}
        aria-pressed={recording}
        aria-label={recording ? "Recording. Release to stop." : "Hold to record"}
        onPointerDown={handlePointerDown}
        onPointerUp={stopRecording}
        onPointerLeave={stopRecording}
        onPointerCancel={stopRecording}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onContextMenu={(event) => event.preventDefault()}
      >
        {recording ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
        {recording ? "Recording" : "Hold to shadow-panel"}
      </Button>

      {clipUrl ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="shadow-none"
          onClick={playClip}
        >
          <Play aria-hidden="true" />
          Your clip
        </Button>
      ) : null}

      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shadow-none"
        onClick={onPlayModel}
        title={modelLabel ? `Replay: ${modelLabel}` : "Replay the model"}
      >
        <Volume2 aria-hidden="true" />
        Model
      </Button>

      {error ? (
        <p role="status" className="w-full text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
