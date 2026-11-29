"use client";

import { motion } from "framer-motion";
import { CheckCircle2, Circle, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProficiencyLevel } from "@/lib/curriculum/structure";

interface LearningPathVisualizerProps {
  currentLevel: ProficiencyLevel;
  completedLevels: ProficiencyLevel[];
  onLevelClick?: (level: ProficiencyLevel) => void;
}

const levels: ProficiencyLevel[] = [
  "absolute-beginner",
  "beginner",
  "elementary",
  "intermediate",
  "upper-intermediate",
  "advanced",
  "fluent",
  "expert",
];

const levelLabels: Record<ProficiencyLevel, { zh: string; en: string }> = {
  "absolute-beginner": { zh: "零基础", en: "Absolute Beginner" },
  beginner: { zh: "初级", en: "Beginner" },
  elementary: { zh: "基础", en: "Elementary" },
  intermediate: { zh: "中级", en: "Intermediate" },
  "upper-intermediate": { zh: "中高级", en: "Upper Intermediate" },
  advanced: { zh: "高级", en: "Advanced" },
  fluent: { zh: "流利", en: "Fluent" },
  expert: { zh: "专家", en: "Expert" },
};

export function LearningPathVisualizer({
  currentLevel,
  completedLevels,
  onLevelClick,
}: LearningPathVisualizerProps) {
  const currentIndex = levels.indexOf(currentLevel);

  return (
    <div className="relative">
      {/* Timeline line */}
      <div className="absolute left-8 top-0 bottom-0 w-0.5 bg-border" />

      {/* Levels */}
      <div className="relative space-y-6">
        {levels.map((level, index) => {
          const isCompleted = completedLevels.includes(level);
          const isCurrent = level === currentLevel;
          const isLocked = index > currentIndex && !isCompleted;

          return (
            <motion.div
              key={level}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.1 }}
              className="relative flex items-center space-x-4"
            >
              {/* Icon */}
              <div className="relative z-10">
                {isCompleted ? (
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-success shadow-panel"
                  >
                    <CheckCircle2 className="h-8 w-8 text-on-success" />
                  </motion.div>
                ) : isCurrent ? (
                  <motion.div
                    animate={{ scale: [1, 1.1, 1] }}
                    transition={{ repeat: Infinity, duration: 2 }}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-brand shadow-panel ring-4 ring-focus-ring"
                  >
                    <Circle className="h-8 w-8 text-brand-contrast fill-brand-contrast" />
                  </motion.div>
                ) : isLocked ? (
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-border">
                    <Lock className="h-8 w-8 text-text-muted" />
                  </div>
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-full border border-border bg-surface">
                    <Circle className="h-8 w-8 text-text-muted" />
                  </div>
                )}
              </div>

              {/* Content */}
              <div
                className={cn(
                  "flex-1 rounded-chip border p-4 transition-colors",
                  isCurrent
                    ? "border-brand bg-brand/10 shadow-panel"
                    : isCompleted
                    ? "border-success/30 bg-success/10"
                    : isLocked
                    ? "border-border bg-background opacity-50"
                    : "border-border bg-surface hover:border-border hover:shadow-panel cursor-pointer"
                )}
                onClick={() => !isLocked && onLevelClick?.(level)}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold text-text">
                      {levelLabels[level].zh}
                    </h3>
                    <p className="text-sm text-text-muted">{levelLabels[level].en}</p>
                  </div>
                  {isCurrent && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="rounded-full bg-brand px-3 py-1 text-xs font-medium text-brand-contrast"
                    >
                      当前
                    </motion.div>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

