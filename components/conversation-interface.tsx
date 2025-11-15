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
  timestamp: Date;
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
      timestamp: new Date(),
    },
  ]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Initialize audio visualization
  const setupAudioVisualization = async (stream: MediaStream) => {
    audioContextRef.current = new AudioContext();
    analyserRef.current = audioContextRef.current.createAnalyser();
    const source = audioContextRef.current.createMediaStreamSource(stream);
    source.connect(analyserRef.current);
    analyserRef.current.fftSize = 256;

    const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
    
    const updateLevel = () => {
      if (analyserRef.current && isRecording) {
        analyserRef.current.getByteFrequencyData(dataArray);
        const average = dataArray.reduce((a, b) => a + b) / dataArray.length;
        setAudioLevel(average / 255);
        requestAnimationFrame(updateLevel);
      }
    };
    updateLevel();
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      mediaRecorderRef.current = new MediaRecorder(stream);
      audioChunksRef.current = [];

      mediaRecorderRef.current.ondataavailable = (event) => {
        audioChunksRef.current.push(event.data);
      };

      mediaRecorderRef.current.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        await processAudio(audioBlob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorderRef.current.start();
      setIsRecording(true);
      
      await setupAudioVisualization(stream);
    } catch (error) {
      console.error("[v0] Error starting recording:", error);
      alert("Could not access microphone. Please check permissions.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setAudioLevel(0);
      
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    }
  };

  const processAudio = async (audioBlob: Blob) => {
    setIsProcessing(true);

    try {
      // Convert audio to base64 for API
      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      
      await new Promise((resolve) => {
        reader.onloadend = resolve;
      });

      const audioData = reader.result as string;

      // TODO: Send to pronunciation analysis API
      // For now, simulate transcription
      const userMessage: Message = {
        role: "user",
        content: "[Recorded audio - transcription coming soon]",
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, userMessage]);

      // Get AI response
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMessage.content,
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
      }

    } catch (error) {
      console.error("[v0] Error processing audio:", error);
    } finally {
      setIsProcessing(false);
    }
  };

  const saveConversation = async () => {
    try {
      const supabase = createClient();
      
      const { error } = await supabase
        .from("conversation_sessions")
        .insert({
          user_id: userId,
          speaking_style: speakingStyle,
          conversation_log: messages,
          duration_seconds: Math.floor((new Date().getTime() - messages[0].timestamp.getTime()) / 1000),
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
      <nav className="border-b bg-white">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
          <div className="flex items-center gap-2">
            <div className="text-2xl font-bold text-slate-900">道</div>
            <div className="text-sm text-slate-600">Voice Practice</div>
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
                <label className="mb-2 block text-sm font-medium text-slate-700">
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
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Your Level
                </label>
                <div className="flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm capitalize text-slate-600">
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
                    className={`max-w-[80%] rounded-lg p-4 ${
                      message.role === "user"
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-900"
                    }`}
                  >
                    <div className="mb-1 font-medium">{message.content}</div>
                    {message.translation && (
                      <div className="text-sm opacity-75">{message.translation}</div>
                    )}
                    <div className="mt-2 text-xs opacity-60">
                      {message.timestamp.toLocaleTimeString()}
                    </div>
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          </CardContent>
        </Card>

        {/* Recording Controls */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col items-center gap-4">
              {/* Audio Level Visualizer */}
              {isRecording && (
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-blue-600 transition-all duration-100"
                    style={{ width: `${audioLevel * 100}%` }}
                  />
                </div>
              )}

              {/* Record Button */}
              <Button
                size="lg"
                onClick={isRecording ? stopRecording : startRecording}
                disabled={isProcessing}
                className={`h-20 w-20 rounded-full ${
                  isRecording ? "bg-red-600 hover:bg-red-700" : ""
                }`}
              >
                {isRecording ? (
                  <MicOff className="h-8 w-8" />
                ) : (
                  <Mic className="h-8 w-8" />
                )}
              </Button>

              <p className="text-center text-sm text-slate-600">
                {isRecording
                  ? "Recording... Click to stop"
                  : isProcessing
                  ? "Processing your speech..."
                  : "Click to start speaking"}
              </p>

              {isProcessing && (
                <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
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
        <Card className="mt-6 border-blue-200 bg-blue-50">
          <CardContent className="pt-6">
            <h3 className="mb-2 font-semibold text-blue-900">
              Tips for Better Practice
            </h3>
            <ul className="space-y-1 text-sm text-blue-800">
              <li>• Speak clearly and at a natural pace</li>
              <li>• Focus on tone accuracy - it's crucial in Mandarin</li>
              <li>• Try to mimic the AI's pronunciation patterns</li>
              <li>• Practice regularly for best results</li>
              <li>• Don't worry about mistakes - they're part of learning!</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
