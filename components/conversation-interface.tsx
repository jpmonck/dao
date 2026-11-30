"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Mic, MicOff, Volume2, ArrowLeft, Loader2 } from 'lucide-react';
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

interface ConversationInterfaceProps {
  userId: string;
  userLevel: string;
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
  audioUrl?: string; // For TTS playback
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

declare global {
  interface Window {
    webkitSpeechRecognition: any;
    SpeechRecognition: any;
  }
}

export function ConversationInterface({ userId, userLevel }: ConversationInterfaceProps) {
  const [speakingStyle, setSpeakingStyle] = useState<string>("casual");
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content: "你好！我们开始练习对话吧。(Nǐ hǎo! Wǒmen kāishǐ liànxí duìhuà ba.)",
      translation: "Hello! Let's start practicing conversation.",
    },
  ]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [interimTranscript, setInterimTranscript] = useState("");

  const recognitionRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      
      if (!SpeechRecognition) {
        console.error("[v0] Web Speech API not supported in this browser");
        return;
      }

      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = 'zh-CN'; // Mandarin Chinese

      recognitionRef.current.onresult = (event: any) => {
        let interim = '';
        let final = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            final += transcript;
          } else {
            interim += transcript;
          }
        }

        if (interim) {
          setInterimTranscript(interim);
        }

        if (final) {
          setInterimTranscript('');
          processTranscript(final);
        }
      };

      recognitionRef.current.onerror = (event: any) => {
        console.error("[v0] Speech recognition error:", event.error);
        if (event.error === 'no-speech') {
          // User stopped speaking, this is normal
          return;
        }
        setIsRecording(false);
        alert(`Speech recognition error: ${event.error}`);
      };

      recognitionRef.current.onend = () => {
        if (isRecording) {
          // Restart if still supposed to be recording
          try {
            recognitionRef.current.start();
          } catch (error) {
            console.error("[v0] Error restarting recognition:", error);
          }
        }
      };
    }

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  const startRecording = async () => {
    try {
      if (!recognitionRef.current) {
        alert("Speech recognition not supported in this browser. Please use Chrome, Edge, or Safari.");
        return;
      }

      recognitionRef.current.start();
      setIsRecording(true);
    } catch (error) {
      console.error("[v0] Error starting recording:", error);
      alert("Could not start speech recognition. Please check permissions.");
    }
  };

  const stopRecording = () => {
    if (recognitionRef.current && isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
      setInterimTranscript('');
    }
  };

  const processTranscript = async (transcript: string) => {
    if (!transcript.trim()) return;

    setIsProcessing(true);

    try {
      const userMessage: Message = {
        role: "user",
        content: transcript,
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, userMessage]);

      // Get AI response
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: transcript,
          context: {
            userLevel,
            speakingStyle,
            conversationHistory: messages.slice(-5), // Last 5 messages
          },
        }),
      });

      const data = await response.json();
      
      if (data.success) {
        const assistantMessage: Message = {
          role: "assistant",
          content: data.data.message,
          translation: data.data.translation,
          timestamp: new Date(),
        };
        setMessages(prev => [...prev, assistantMessage]);

        // Generate audio for the AI response
        try {
          const audioResponse = await fetch("/api/voice/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: data.data.message.split('(')[0].trim(), // Remove pinyin annotations
              speakingStyle,
            }),
          });

          const audioData = await audioResponse.json();
          if (audioData.success && audioData.data.audioUrl) {
            // Store audio URL in message (we'll add this to the Message interface)
            assistantMessage.audioUrl = audioData.data.audioUrl;
            setMessages(prev => {
              const updated = [...prev];
              updated[updated.length - 1] = { ...updated[updated.length - 1], audioUrl: audioData.data.audioUrl };
              return updated;
            });
          }
        } catch (audioError) {
          console.warn("[Conversation] Could not generate audio:", audioError);
          // Don't fail the whole conversation if audio fails
        }
      } else {
        // Show error to user
        const errorMessage: Message = {
          role: "assistant",
          content: `Sorry, I encountered an error: ${data.error || 'Unknown error'}. Please try again.`,
          timestamp: new Date(),
        };
        setMessages(prev => [...prev, errorMessage]);
      }

    } catch (error) {
      console.error("[Conversation] Error processing transcript:", error);
      const errorMessage: Message = {
        role: "assistant",
        content: "Sorry, I'm having trouble connecting. Please check your connection and try again.",
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsProcessing(false);
    }
  };

  const saveConversation = async () => {
    try {
      const supabase = createClient();
      // The greeting carries no timestamp, so measure from the first real turn.
      const startedAt = messages.find((message) => message.timestamp)?.timestamp;
      
      const { error } = await supabase
        .from("conversation_sessions")
        .insert({
          user_id: userId,
          speaking_style: speakingStyle,
          conversation_log: messages,
          duration_seconds: startedAt
            ? Math.floor((Date.now() - startedAt.getTime()) / 1000)
            : 0,
        });

      if (error) throw error;

      alert("Conversation saved successfully!");
    } catch (error) {
      console.error("[v0] Error saving conversation:", error);
    }
  };

  return (
    <>
      {/* Navigation */}
      <nav className="border-b bg-surface">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 text-text-muted hover:text-text"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
          <div className="flex items-center gap-2">
            <div className="text-2xl font-bold text-seal">道</div>
            <div className="text-sm text-text-muted">Voice Practice</div>
          </div>
        </div>
      </nav>

      <div className="container mx-auto max-w-4xl px-4 py-8">
        {/* Settings */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Conversation Settings</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex-1">
                <label className="mb-2 block text-sm font-medium text-text">
                  Speaking Style
                </label>
                <Select value={speakingStyle} onValueChange={setSpeakingStyle}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="formal">Formal / Business</SelectItem>
                    <SelectItem value="casual">Casual / Friends</SelectItem>
                    <SelectItem value="auntie">Auntie Style</SelectItem>
                    <SelectItem value="uncle">Uncle Style</SelectItem>
                    <SelectItem value="teen">Teen / Slang</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1">
                <label className="mb-2 block text-sm font-medium text-text">
                  Your Level
                </label>
                <div className="flex h-10 items-center rounded-chip border border-border bg-background px-3 text-sm capitalize text-text-muted">
                  {userLevel}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Conversation Display */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Conversation</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-96 space-y-4 overflow-y-auto">
              {messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex ${
                    message.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[80%] rounded-chip p-4 ${
                      message.role === "user"
                        ? "bg-brand text-brand-contrast"
                        : "bg-surface text-text"
                    }`}
                  >
                    <div className="mb-1 font-medium">{message.content}</div>
                    {message.translation && (
                      <div className="text-sm opacity-75">{message.translation}</div>
                    )}
                    <div className="mt-2 flex items-center justify-between">
                      {message.timestamp ? (
                        <div className="text-xs opacity-60">
                          {timeFormat.format(message.timestamp)}
                        </div>
                      ) : null}
                      {message.role === "assistant" && message.audioUrl && (
                        <button
                          onClick={() => {
                            const audio = new Audio(message.audioUrl);
                            audio.play().catch(console.error);
                          }}
                          className="ml-2 rounded-full p-1.5 hover:bg-border"
                          title="Play audio"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {interimTranscript && (
                <div className="flex justify-end">
                  <div className="max-w-[80%] rounded-chip border border-brand/40 bg-brand/10 p-4">
                    <div className="mb-1 font-medium text-brand">
                      {interimTranscript}
                    </div>
                    <div className="text-xs text-brand">Speaking...</div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </CardContent>
        </Card>

        {/* Recording Controls */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col items-center gap-4">
              {isRecording && (
                <div className="flex items-center gap-2 text-sm text-danger">
                  <div className="h-3 w-3 rounded-full bg-danger" />
                  Listening...
                </div>
              )}

              {/* Record Button */}
              <Button
                size="lg"
                onClick={isRecording ? stopRecording : startRecording}
                disabled={isProcessing}
                className={`h-20 w-20 rounded-full ${
                  isRecording ? "bg-danger hover:bg-danger/90" : ""
                }`}
              >
                {isRecording ? (
                  <MicOff className="h-8 w-8" />
                ) : (
                  <Mic className="h-8 w-8" />
                )}
              </Button>

              <p className="text-center text-sm text-text-muted">
                {isRecording
                  ? "Speak in Mandarin... Click to stop"
                  : isProcessing
                  ? "Processing your speech..."
                  : "Click to start speaking"}
              </p>

              {isProcessing && (
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
              )}

              {/* Action Buttons */}
              <div className="mt-4 flex gap-4">
                <Button variant="outline" onClick={saveConversation}>
                  Save Conversation
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setMessages([messages[0]]);
                  }}
                >
                  Clear History
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Info Card */}
        <Card className="mt-6 border-brand/30 bg-brand/10">
          <CardContent className="pt-6">
            <h3 className="mb-2 font-semibold text-brand">
              Tips for Better Practice
            </h3>
            <ul className="space-y-1 text-sm text-brand">
              <li>• Speak clearly and at a natural pace</li>
              <li>• Focus on tone accuracy - it's crucial in Mandarin</li>
              <li>• Try to mimic the AI's pronunciation patterns</li>
              <li>• Practice regularly for best results</li>
              <li>• Don't worry about mistakes - they're part of learning!</li>
              <li>• Works best in Chrome, Edge, or Safari browsers</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
