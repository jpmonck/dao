import { cn } from "@/lib/utils";

export type ToneContourTone = 0 | 1 | 2 | 3 | 4;

export interface ToneContourProps {
  /** Normalized 0..1 pitch points. Values outside the range are clamped. */
  points?: number[];
  tone?: ToneContourTone;
  width?: number;
  height?: number;
  label?: string;
  active?: boolean;
}

const TONE_LABELS: Record<ToneContourTone, string> = {
  0: "轻声",
  1: "一声",
  2: "二声",
  3: "三声",
  4: "四声",
};

interface Point {
  x: number;
  y: number;
}

function smoothPath(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  }

  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(
      2,
    )}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return path;
}

/**
 * A small, presentation-only pitch contour. It never measures learner audio;
 * it draws the lesson's tone template.
 */
export function ToneContour({
  points,
  tone,
  width = 320,
  height = 120,
  label,
  active = false,
}: ToneContourProps) {
  const chartWidth = Number.isFinite(width) && width > 40 ? width : 320;
  const chartHeight = Number.isFinite(height) && height > 32 ? height : 120;
  const padX = 16;
  const padTop = 24;
  const padBottom = 14;
  const innerWidth = Math.max(1, chartWidth - padX * 2);
  const innerHeight = Math.max(1, chartHeight - padTop - padBottom);

  const source = Array.isArray(points) ? points : [];
  const values = source.map((value) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(1, Math.max(0, value))
      : 0.5,
  );
  const hasCurve = values.length >= 2;

  const coords: Point[] = values.map((value, index) => ({
    x: padX + (index / Math.max(1, values.length - 1)) * innerWidth,
    y: padTop + (1 - value) * innerHeight,
  }));

  const baselineY = padTop + innerHeight;
  const toneLabel = tone === undefined ? null : TONE_LABELS[tone];
  const accessibleLabel = [
    "Tone contour",
    toneLabel ? toneLabel : null,
    label ? label : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <svg
      viewBox={`0 0 ${chartWidth} ${chartHeight}`}
      role="img"
      aria-label={accessibleLabel}
      className="h-auto w-full overflow-visible"
    >
      <title>{accessibleLabel}</title>

      <g aria-hidden="true">
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const y = padTop + fraction * innerHeight;
          return (
            <line
              key={`h-${fraction}`}
              x1={padX}
              y1={y}
              x2={padX + innerWidth}
              y2={y}
              strokeWidth={1}
              className="stroke-border opacity-70 dark:stroke-slate-700"
            />
          );
        })}
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const x = padX + fraction * innerWidth;
          return (
            <line
              key={`v-${fraction}`}
              x1={x}
              y1={padTop}
              x2={x}
              y2={padTop + innerHeight}
              strokeWidth={1}
              className="stroke-border opacity-40 dark:stroke-slate-700"
            />
          );
        })}
        <line
          x1={padX}
          y1={baselineY}
          x2={padX + innerWidth}
          y2={baselineY}
          strokeWidth={1.5}
          className="stroke-slate-300 dark:stroke-slate-600"
        />
      </g>

      {toneLabel ? (
        <text
          x={chartWidth - padX}
          y={14}
          textAnchor="end"
          fontSize={11}
          className="fill-muted-foreground"
        >
          {toneLabel}
        </text>
      ) : null}

      {label ? (
        <text
          x={padX}
          y={14}
          textAnchor="start"
          fontSize={11}
          className="fill-muted-foreground"
        >
          {label}
        </text>
      ) : null}

      {hasCurve ? (
        <g aria-hidden="true">
          <path
            d={smoothPath(coords)}
            fill="none"
            strokeWidth={active ? 2.75 : 2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={cn(
              active
                ? "stroke-primary"
                : "stroke-slate-400 dark:stroke-slate-500",
            )}
          />
          {coords.map((point, index) => (
            <circle
              key={`dot-${index}`}
              cx={point.x}
              cy={point.y}
              r={active ? 3.25 : 2.75}
              className={cn(
                active ? "fill-primary" : "fill-slate-400 dark:fill-slate-500",
              )}
            />
          ))}
        </g>
      ) : (
        <g aria-hidden="true">
          <text
            x={padX + innerWidth / 2}
            y={padTop + innerHeight / 2}
            textAnchor="middle"
            fontSize={11}
            className="fill-muted-foreground"
          >
            No tone data
          </text>
        </g>
      )}
    </svg>
  );
}
