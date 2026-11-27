'use client';

import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';

interface WritingCanvasProps {
  onAnswer: (isCorrect: boolean) => void;
  radical?: any;
}

export function WritingCanvas({ onAnswer, radical }: WritingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [feedback, setFeedback] = useState<'correct' | 'incorrect' | null>(null);

  useEffect(() => {
    // Reset canvas when radical changes
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        setHasDrawn(false);
      }
    }
  }, [radical]);

  if (!radical) {
    return (
      <div className="flex items-center justify-center h-full text-gray-500">
        Select a radical to practice writing
      </div>
    );
  }

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    setIsDrawing(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const rect = canvas.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
    setHasDrawn(true);
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full space-y-6">
      <div className="text-center">
        <h3 className="text-2xl font-bold mb-2 text-gray-800 dark:text-gray-200">
          Practice Writing
        </h3>
        <div className="text-4xl font-serif text-gray-900 dark:text-gray-100 mb-2">
          {radical.radical}
        </div>
        <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">
          {radical.meaning}
        </div>
        {radical.pinyin && (
          <div className="text-xs text-gray-500 dark:text-gray-500 mb-4">
            {radical.pinyin}
          </div>
        )}
        <div className="text-sm text-gray-600 dark:text-gray-400">
          Trace the radical on the canvas below
        </div>
      </div>

      <div className="relative">
        <canvas
          ref={canvasRef}
          width={400}
          height={400}
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
          className="border-2 border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-slate-900 cursor-crosshair"
          style={{ touchAction: 'none' }}
        />
        {/* Reference character overlay (semi-transparent) */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-9xl font-serif text-gray-200 dark:text-gray-700 opacity-30">
            {radical.radical}
          </div>
        </div>
      </div>

      <div className="flex space-x-4">
        <button
          onClick={() => {
            clearCanvas();
            setHasDrawn(false);
          }}
          className="px-6 py-2 bg-gray-500 hover:bg-gray-600 text-white rounded-lg"
        >
          Clear
        </button>
        <button
          onClick={() => {
            if (!hasDrawn) return;
            
            // Simple check - in production, use stroke order recognition
            // For now, always mark as correct if something was drawn
            const isCorrect = hasDrawn;
            setFeedback(isCorrect ? 'correct' : 'incorrect');
            onAnswer(isCorrect);
            
            setTimeout(() => {
              clearCanvas();
              setHasDrawn(false);
              setFeedback(null);
            }, 2000);
          }}
          disabled={!hasDrawn}
          className={`
            px-6 py-2 rounded-lg transition-all font-semibold
            ${hasDrawn
              ? 'bg-green-500 hover:bg-green-600 text-white'
              : 'bg-gray-300 dark:bg-gray-700 text-gray-500 cursor-not-allowed'
            }
          `}
        >
          Check
        </button>
        
        {/* Feedback */}
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`text-center font-bold text-lg ${
              feedback === 'correct' 
                ? 'text-green-600 dark:text-green-400' 
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {feedback === 'correct' ? '✓ Good job! Keep practicing!' : '✗ Try again!'}
          </motion.div>
        )}
      </div>
    </div>
  );
}

