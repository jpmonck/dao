"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2, Mic, MicOff, Send, Volume2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ConversationInterfaceProps {
  userId: string;
  userLevel: string;
  /**
   * Whether this deployment has a model key. A missing key is a normal state,
   * not an error: the page says so once and points at the tutors that run
   * entirely in the browser instead of pretending to answer.
   */
  tutorConfigured: boolean;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  translation?: string;
  /**
   * Optional because the seeded greeting has no honest timestamp: it is written
   * at render time, so the server and the browser would disagree about the
   * clock and the locale. Real messages are stamped when they arrive.
   */
  timestamp?: Date;
  audioUrl?: string;
}

/**
 * Explicit locale and options: the bubble text is rendered again during
 * hydration, and `toLocaleTimeString()` with no arguments would read the
 * browser's locale and clock instead of the one that produced the markup.
 */
const timeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

const SPEAKING_STYLES = [
  { value: "casual", label: "Casual — friends" },
  { value: "formal", label: "Formal — work" },
  { value: "auntie", label: "Auntie" },
  { value: "uncle", label: "Uncle" },
  { value: "teen", label: "Teen" },
] as const;

/** The sentence a failed turn leaves behind. Never the provider's own words. */
const UNREACHABLE =
  "The tutor could not answer just now. Try again in a moment.";

declare global {
  interface Window {
    webkitSpeechRecognition: any;
    SpeechRecognition: any;
  }
}

export function ConversationInterface({
  userId,
  userLevel,
  tutorConfigured,
}: ConversationInterfaceProps) {
  const [speakingStyle, setSpeakingStyle] = useState<string>("casual");
  const [isRecording, setIsRecording] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [speechSupported, setSpeechSupported] = useState<boolean | null>(null);
  const [draft, setDraft] = useState("");

  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content: "你好！我们开始练习对话吧。(Nǐ hǎo! Wǒmen kāishǐ liànxí duìhuà ba.)",
      translation: "Hello! Let's start practicing conversation.",
    },
  ]);

  const recognitionRef = useRef<any>(null);
  const shouldListenRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<Message[]>(messages);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // The transcript handler runs from a listener registered once, so it must
  // call the latest `send` rather than the one from the render that created it.
  // Without this, every request carried the seeded greeting and the speaking
  // style the page started with.
  const sendRef = useRef<(text: string) => void>(() => {});

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const push = useCallback((message: Message) => {
    setMessages((current) => [...current, message]);
  }, []);

  const send = useCallback(
    async (transcript: string) => {
      const text = transcript.trim();
      if (!text || isBusy) return;

      setIsBusy(true);
      setStatus(null);
      setNotice(null);

      const outgoing: Message = {
        role: "user",
        content: text,
        timestamp: new Date(),
      };

      // Read the history from the ref: the setter below may run later, and the
      // request must carry what was said, not an empty array.
      const history = [...messagesRef.current, outgoing]
        .slice(-6)
        .map((message) => ({ role: message.role, content: message.content }));

      push(outgoing);

      try {
        const response = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            context: { userLevel, speakingStyle, conversationHistory: history },
          }),
        });

        if (response.status === 401) {
          setStatus("Your session has ended. Sign in again to keep the conversation.");
          return;
        }
        if (response.status === 429) {
          setStatus(
            "That is a lot of turns at once. Wait a moment, then send another — nothing said here is lost.",
          );
          return;
        }

        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.success) {
          setStatus(typeof data?.error === "string" ? data.error : UNREACHABLE);
          return;
        }

        const reply: Message = {
          role: "assistant",
          content: data.data.message,
          translation: data.data.translation,
          timestamp: new Date(),
        };
        push(reply);

        // The clip is an enhancement: a failed synthesis leaves the text turn.
        try {
          const audioResponse = await fetch("/api/voice/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              // Drop the pinyin annotation before speaking the line.
              text: String(data.data.message).split("(")[0].trim(),
              speakingStyle,
            }),
          });
          const audioData = await audioResponse.json().catch(() => null);
          const audioUrl = audioData?.data?.audioUrl;
          if (audioData?.success && typeof audioUrl === "string") {
            setMessages((current) =>
              current.map((message) =>
                message.timestamp === reply.timestamp ? { ...message, audioUrl } : message,
              ),
            );
          }
        } catch {
          // Keep the text turn; the learner can still read the reply.
        }
      } catch {
        setStatus(UNREACHABLE);
      } finally {
        setIsBusy(false);
      }
    },
    [isBusy, push, speakingStyle, userLevel],
  );

  useEffect(() => {
    sendRef.current = (text: string) => {
      void send(text);
    };
  }, [send]);

  useEffect(() => {
    const Recognition =
      typeof window !== "undefined"
        ? window.SpeechRecognition || window.webkitSpeechRecognition
        : null;

    if (!Recognition) {
      setSpeechSupported(false);
      return;
    }
    setSpeechSupported(true);

    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "zh-CN";

    recognition.onresult = (event: any) => {
      let interim = "";
      let final = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const transcript = event.results[index][0].transcript;
        if (event.results[index].isFinal) final += transcript;
        else interim += transcript;
      }
      if (final) sendRef.current(final);
      if (!final && interim) setStatus(`Listening: ${interim}`);
    };

    recognition.onerror = (event: any) => {
      if (event.error === "no-speech") return;
      setIsRecording(false);
      shouldListenRef.current = false;
      setStatus(
        event.error === "not-allowed"
          ? "The microphone is blocked. Allow it in the browser, or type the line below."
          : "Speech recognition stopped. You can type the line below instead.",
      );
    };

    recognition.onend = () => {
      if (shouldListenRef.current) {
        try {
          recognition.start();
        } catch {
          setIsRecording(false);
          shouldListenRef.current = false;
        }
      }
    };

    recognitionRef.current = recognition;
    return () => {
      shouldListenRef.current = false;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        // Already stopped.
      }
      recognitionRef.current = null;
    };
  }, []);

  const startRecording = () => {
    const recognition = recognitionRef.current;
    if (!recognition) {
      setStatus("This browser has no speech recognition. Type the line below instead.");
      return;
    }
    setStatus(null);
    setNotice(null);
    shouldListenRef.current = true;
    try {
      recognition.start();
      setIsRecording(true);
    } catch {
      shouldListenRef.current = false;
      setStatus("Could not start the microphone. Check the browser's permission.");
    }
  };

  const stopRecording = () => {
    shouldListenRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      // Already stopped.
    }
    setIsRecording(false);
  };

  const submitTyped = (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft;
    setDraft("");
    void send(text);
  };

  const saveConversation = async () => {
    setNotice(null);
    setStatus(null);
    try {
      // The conversation is the only thing this page needs an account for, so
      // the account client is fetched here rather than on every page load.
      const { createOptionalClient } = await import("@/lib/supabase/client");
      const supabase = createOptionalClient();
      if (!supabase) {
        setStatus("Accounts are not set up on this deployment, so this transcript stays in the browser.");
        return;
      }

      const startedAt = messages.find((message) => message.timestamp)?.timestamp;
      const { error } = await supabase.from("conversation_sessions").insert({
        user_id: userId,
        speaking_style: speakingStyle,
        conversation_log: messages,
        duration_seconds: startedAt
          ? Math.floor((Date.now() - startedAt.getTime()) / 1000)
          : 0,
      });

      if (error) {
        setStatus("The conversation could not be saved to your account. It is still on screen.");
        return;
      }
      setNotice("Conversation saved.");
    } catch {
      setStatus("The conversation could not be saved to your account. It is still on screen.");
    }
  };

  const clearConversation = () => {
    setMessages((current) => current.slice(0, 1));
    setStatus(null);
    setNotice(null);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text">Conversation practice</h1>
          <p className="mt-1 text-sm leading-relaxed text-text-muted">
            Say or type a line in Mandarin. The tutor answers in Mandarin and keeps the
            thread, so the next line can build on it.
          </p>
        </div>
        <Link
          href="/conversation/history"
          className="text-sm font-medium text-brand underline underline-offset-4"
        >
          Saved conversations
        </Link>
      </div>

      {!tutorConfigured ? (
        <Card className="mt-6 border-border">
          <CardHeader>
            <CardTitle>The spoken tutor is not switched on here</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed text-text-muted">
            <p>
              This deployment has no model key, so a free-form tutor cannot answer. The
              scripted tutors run entirely in this browser — no account, no key, no server —
              and the speaking loop checks new lines against the material the course teaches.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/tutors"
                className="rounded-chip bg-primary px-3 py-1.5 font-medium text-primary-foreground"
              >
                Open scripted tutors
              </Link>
              <Link
                href="/speaking"
                className="rounded-chip border border-border px-3 py-1.5 font-medium text-text"
              >
                Speaking loop
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="mt-6">
            <CardContent className="pt-6">
              <div className="flex flex-wrap items-center gap-4">
                <div className="min-w-48 flex-1">
                  <label
                    htmlFor="speaking-style"
                    className="mb-1 block text-xs font-medium text-text-muted"
                  >
                    Speaking style
                  </label>
                  <Select value={speakingStyle} onValueChange={setSpeakingStyle}>
                    <SelectTrigger id="speaking-style" aria-label="Speaking style">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SPEAKING_STYLES.map((style) => (
                        <SelectItem key={style.value} value={style.value}>
                          {style.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-text-muted">Your level</p>
                  <p className="text-sm capitalize text-text">{userLevel}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="mt-4">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Conversation</CardTitle>
            </CardHeader>
            <CardContent>
              <div
                className="max-h-96 space-y-3 overflow-y-auto pr-1"
                role="log"
                aria-label="Conversation so far"
                aria-live="polite"
              >
                {messages.map((message, index) => (
                  <div
                    key={`${message.role}-${index}`}
                    className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-panel px-4 py-3 ${
                        message.role === "user"
                          ? "bg-brand text-brand-contrast"
                          : "bg-surface-raised text-text"
                      }`}
                    >
                      <p className="font-medium" lang="zh-Hans">
                        {message.content}
                      </p>
                      {message.translation ? (
                        <p className="mt-1 text-sm text-text-muted">{message.translation}</p>
                      ) : null}
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <span className="text-xs text-text-muted">
                          {message.timestamp ? timeFormat.format(message.timestamp) : ""}
                        </span>
                        {message.audioUrl ? (
                          <button
                            type="button"
                            aria-label="Play this reply"
                            className="rounded-chip p-1.5 text-text-muted hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            onClick={() => {
                              void new Audio(message.audioUrl).play().catch(() => {
                                setStatus("The audio could not play. The text is still here.");
                              });
                            }}
                          >
                            <Volume2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </CardContent>
          </Card>

          <Card className="mt-4">
            <CardContent className="pt-6">
              <div className="flex flex-col items-center gap-3">
                <Button
                  type="button"
                  size="lg"
                  onClick={isRecording ? stopRecording : startRecording}
                  disabled={isBusy}
                  aria-pressed={isRecording}
                  aria-label={isRecording ? "Stop recording" : "Start speaking"}
                  className={`h-16 w-16 rounded-full ${
                    isRecording ? "bg-danger text-on-danger hover:bg-danger/90" : ""
                  }`}
                >
                  {isRecording ? (
                    <MicOff className="h-7 w-7" aria-hidden="true" />
                  ) : (
                    <Mic className="h-7 w-7" aria-hidden="true" />
                  )}
                </Button>

                <p className="text-center text-sm text-text-muted" aria-live="polite">
                  {isRecording
                    ? "Listening — speak in Mandarin, then stop."
                    : isBusy
                      ? "The tutor is answering…"
                      : "Tap to speak, or type below."}
                </p>

                {isBusy ? (
                  <Loader2 className="h-5 w-5 animate-spin text-brand" aria-hidden="true" />
                ) : null}

                {speechSupported === false ? (
                  <p className="max-w-md text-center text-xs leading-relaxed text-text-muted">
                    This browser has no speech recognition, so typing is the way in. Chrome,
                    Edge and Safari can listen.
                  </p>
                ) : null}
              </div>

              <form onSubmit={submitTyped} className="mt-5 flex items-center gap-2">
                <label htmlFor="conversation-draft" className="sr-only">
                  Your line in Mandarin
                </label>
                <input
                  id="conversation-draft"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Type hanzi or pinyin (ni3 hao3)"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  lang="zh-CN"
                  className="min-w-0 flex-1 rounded-chip border border-border bg-background px-3 py-2 text-base text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40"
                />
                <Button
                  type="submit"
                  disabled={isBusy || draft.trim().length === 0}
                  aria-label="Send line"
                  className="gap-1.5"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Send</span>
                </Button>
              </form>

              {status ? (
                <p role="status" className="mt-3 text-sm leading-relaxed text-text-muted">
                  {status}
                </p>
              ) : null}
              {notice ? (
                <p role="status" className="mt-3 text-sm font-medium text-success">
                  {notice}
                </p>
              ) : null}

              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="outline" onClick={saveConversation} disabled={isBusy}>
                  Save conversation
                </Button>
                <Button variant="outline" onClick={clearConversation} disabled={isBusy}>
                  Clear screen
                </Button>
                <Link
                  href="/conversation/history"
                  className="inline-flex items-center gap-1.5 rounded-chip px-3 py-2 text-sm font-medium text-brand underline underline-offset-4"
                >
                  History
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
