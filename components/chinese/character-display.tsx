"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Volume2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface CharacterDisplayProps {
  character: string;
  pinyin: string;
  meaning: string;
  size?: "sm" | "md" | "lg" | "xl";
  showStrokes?: boolean;
  showComponents?: boolean;
  onPlayAudio?: () => void;
  decomposition?: {
    radical?: string;
    phonetic?: string;
    semanticHint?: string;
  };
}

const sizeClasses = {
  sm: "text-3xl",
  md: "text-5xl",
  lg: "text-7xl",
  xl: "text-9xl",
};

export function CharacterDisplay({
  character,
  pinyin,
  meaning,
  size = "lg",
  showStrokes = false,
  showComponents = true,
  onPlayAudio,
  decomposition,
}: CharacterDisplayProps) {
  const [showPinyin, setShowPinyin] = useState(false);
  const [showMeaning, setShowMeaning] = useState(false);

  return (
    <div className="flex flex-col items-center space-y-4 p-6 bg-gradient-to-br from-blue-50 to-cyan-50 rounded-2xl border border-blue-100">
      {/* Character */}
      <motion.div
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5 }}
        className="relative"
      >
        <div
          className={cn(
            "font-chinese font-bold text-gray-900 select-none cursor-pointer",
            sizeClasses[size]
          )}
          onClick={() => {
            setShowPinyin(!showPinyin);
            if (onPlayAudio) onPlayAudio();
          }}
        >
          {character}
        </div>

        {/* Pinyin overlay */}
        <AnimatePresence>
          {showPinyin && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute -top-8 left-1/2 transform -translate-x-1/2"
            >
              <div className="bg-blue-600 text-white px-3 py-1 rounded-lg text-sm font-medium shadow-lg">
                {pinyin}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Controls */}
      <div className="flex items-center space-x-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setShowPinyin(!showPinyin);
            if (onPlayAudio) onPlayAudio();
          }}
          className="flex items-center space-x-1"
        >
          <Volume2 className="h-4 w-4" />
          <span>发音</span>
        </Button>

        {decomposition && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm">
                  <Info className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                <div className="space-y-1">
                  {decomposition.radical && (
                    <div>
                      <span className="font-semibold">部首:</span> {decomposition.radical}
                    </div>
                  )}
                  {decomposition.phonetic && (
                    <div>
                      <span className="font-semibold">声旁:</span> {decomposition.phonetic}
                    </div>
                  )}
                  {decomposition.semanticHint && (
                    <div>
                      <span className="font-semibold">含义:</span> {decomposition.semanticHint}
                    </div>
                  )}
                </div>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>

      {/* Meaning */}
      <AnimatePresence>
        {showMeaning && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="text-center"
          >
            <div className="text-gray-700 font-medium">{meaning}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Component breakdown */}
      {showComponents && decomposition && (
        <div className="flex items-center justify-center space-x-4 text-sm text-gray-600">
          {decomposition.radical && (
            <div className="flex items-center space-x-1">
              <span className="font-semibold">部首:</span>
              <span className="text-lg">{decomposition.radical}</span>
            </div>
          )}
          {decomposition.phonetic && (
            <div className="flex items-center space-x-1">
              <span className="font-semibold">声旁:</span>
              <span className="text-lg">{decomposition.phonetic}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function cn(...classes: (string | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

