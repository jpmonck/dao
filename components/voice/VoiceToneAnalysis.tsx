'use client';

import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Mic, MicOff, Play, Square, Waves } from 'lucide-react';

interface ToneAnalysis {
  pitch: number[];
  toneAccuracy: number;
  pronunciationScore: number;
  feedback: string[];
  comparison?: {
    user: number[];
    native: number[];
  };
}

export function VoiceToneAnalysis() {
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [analysis, setAnalysis] = useState<ToneAnalysis | null>(null);
  const [waveform, setWaveform] = useState<number[]>([]);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      // Set up audio context for visualization
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const analyser = audioContext.createAnalyser();
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);
      
      analyser.fftSize = 256;
      audioContextRef.current = audioContext;
      analyserRef.current = analyser;

      // Start waveform visualization
      visualizeWaveform(analyser);

      // Set up MediaRecorder
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        setAudioBlob(blob);
        await analyzeAudio(blob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (error) {
      console.error('Error starting recording:', error);
      alert('Could not access microphone. Please check permissions.');
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    }
  }

  function visualizeWaveform(analyser: AnalyserNode) {
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    function updateWaveform() {
      if (!isRecording) return;
      
      analyser.getByteFrequencyData(dataArray);
      const normalized = Array.from(dataArray).map(v => v / 255);
      setWaveform(normalized.slice(0, 50)); // Take first 50 samples for visualization
      
      animationFrameRef.current = requestAnimationFrame(updateWaveform);
    }

    updateWaveform();
  }

  async function analyzeAudio(blob: Blob) {
    // In production, this would call Azure Speech Services or similar
    // For now, simulate analysis
    setTimeout(() => {
      const mockAnalysis: ToneAnalysis = {
        pitch: [120, 140, 130, 125, 135],
        toneAccuracy: 85,
        pronunciationScore: 78,
        feedback: [
          'Good pronunciation of "mā"',
          'Tone 2 needs more emphasis',
          'Overall clarity is excellent',
        ],
        comparison: {
          user: [120, 140, 130, 125, 135],
          native: [115, 145, 125, 120, 140],
        },
      };
      setAnalysis(mockAnalysis);
    }, 1000);
  }

  async function playRecording() {
    if (!audioBlob) return;

    setIsPlaying(true);
    const audio = new Audio(URL.createObjectURL(audioBlob));
    audio.onended = () => setIsPlaying(false);
    await audio.play();
  }

  return (
    <div className="bg-surface rounded-panel border border-border shadow-panel p-6">
      <h2 className="text-2xl font-bold text-text mb-6 flex items-center gap-2">
        <Waves className="w-6 h-6 text-brand" />
        Voice & Tone Analysis
      </h2>

      {/* Recording Controls */}
      <div className="flex items-center justify-center gap-4 mb-6">
        {!isRecording ? (
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={startRecording}
            className="w-20 h-20 rounded-full bg-danger hover:bg-danger/90 text-on-danger flex items-center justify-center shadow-panel transition-colors"
          >
            <Mic className="w-8 h-8" />
          </motion.button>
        ) : (
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={stopRecording}
            className="w-20 h-20 rounded-full bg-danger text-on-danger flex items-center justify-center shadow-panel"
          >
            <Square className="w-8 h-8" />
          </motion.button>
        )}

        {audioBlob && (
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={playRecording}
            disabled={isPlaying}
            className="w-16 h-16 rounded-full bg-brand hover:bg-brand/90 text-brand-contrast flex items-center justify-center shadow-panel transition-colors disabled:opacity-50"
          >
            <Play className="w-6 h-6" />
          </motion.button>
        )}
      </div>

      {/* Waveform Visualization */}
      {isRecording && waveform.length > 0 && (
        <div className="mb-6 h-32 bg-surface rounded-chip p-4 flex items-end gap-1">
          {waveform.map((value, index) => (
            <motion.div
              key={index}
              className="bg-brand rounded-t"
              style={{ width: '2%' }}
              animate={{ height: `${value * 100}%` }}
              transition={{ duration: 0.1 }}
            />
          ))}
        </div>
      )}

      {/* Analysis Results */}
      {analysis && (
        <div className="space-y-4">
          {/* Scores */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-success/10 rounded-chip p-4">
              <div className="text-sm text-success mb-1">Tone Accuracy</div>
              <div className="text-3xl font-bold text-success">
                {analysis.toneAccuracy}%
              </div>
            </div>
            <div className="bg-brand/10 rounded-chip p-4">
              <div className="text-sm text-brand mb-1">Pronunciation Score</div>
              <div className="text-3xl font-bold text-brand">
                {analysis.pronunciationScore}%
              </div>
            </div>
          </div>

          {/* Pitch Comparison */}
          {analysis.comparison && (
            <div className="bg-background rounded-chip p-4">
              <h3 className="font-semibold text-text mb-3">Pitch Comparison</h3>
              <div className="space-y-2">
                <div>
                  <div className="text-xs text-text-muted mb-1">Your Pitch</div>
                  <div className="h-8 bg-brand/10 rounded-chip flex items-end">
                    {analysis.comparison.user.map((pitch, i) => (
                      <motion.div
                        key={i}
                        className="bg-brand rounded-t"
                        style={{ width: '20%', height: `${(pitch / 200) * 100}%` }}
                        initial={{ height: 0 }}
                        animate={{ height: `${(pitch / 200) * 100}%` }}
                        transition={{ delay: i * 0.1 }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-text-muted mb-1">Native Speaker</div>
                  <div className="h-8 bg-success/10 rounded-chip flex items-end">
                    {analysis.comparison.native.map((pitch, i) => (
                      <motion.div
                        key={i}
                        className="bg-success rounded-t"
                        style={{ width: '20%', height: `${(pitch / 200) * 100}%` }}
                        initial={{ height: 0 }}
                        animate={{ height: `${(pitch / 200) * 100}%` }}
                        transition={{ delay: i * 0.1 }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Feedback */}
          <div className="bg-warning/10 rounded-chip p-4">
            <h3 className="font-semibold text-text mb-2">Feedback</h3>
            <ul className="space-y-1">
              {analysis.feedback.map((item, index) => (
                <li key={index} className="text-sm text-text flex items-start gap-2">
                  <span className="text-warning">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Instructions */}
      {!analysis && !isRecording && (
        <div className="text-center text-text-muted py-8">
          <p className="mb-2">Click the microphone to start recording</p>
          <p className="text-sm">Try saying: "你好" (nǐ hǎo)</p>
        </div>
      )}
    </div>
  );
}

