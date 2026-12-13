"use client";

import { useEffect, useRef, useState } from "react";
import { formatDate } from "@/lib/format";
import type { TopSet } from "@/lib/stats";
import { convert, formatWeight } from "@/lib/units";
import type { Unit } from "@/lib/types";

const M = { top: 20, right: 16, bottom: 52, left: 66 };

function niceStep(range: number, target = 4) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
}

/** Heaviest completed set per session, over time. One series, so no legend; values also in the table. */
export function ProgressChart({ series, unit, exerciseName }: { series: TopSet[]; unit: Unit; exerciseName: string }) {
  const [hover, setHover] = useState<number | null>(null);
  // Draw at the real pixel width so axis text stays legible on phones.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setW(Math.max(260, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 480 ? 240 : 300;
  const PW = W - M.left - M.right;
  const PH = H - M.top - M.bottom;

  const values = series.map((t) => convert(t.weight, t.unit, unit));
  const times = series.map((t) => Date.parse(t.date));
  const bestIdx = values.reduce((bi, v, i) => (v > values[bi] + 1e-9 ? i : bi), 0);

  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi - lo < 1e-9) {
    const pad = Math.max(hi * 0.1, 5);
    lo -= pad;
    hi += pad;
  }
  const step = niceStep(hi - lo);
  const yMin = Math.max(0, Math.floor(lo / step) * step);
  const yMax = Math.ceil(hi / step) * step;
  const yTicks: number[] = [];
  for (let v = yMin; v <= yMax + step / 1000; v += step) yTicks.push(Number(v.toFixed(4)));

  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const x = (i: number) => (series.length === 1 || tMax === tMin ? M.left + PW / 2 : M.left + ((times[i] - tMin) / (tMax - tMin)) * PW);
  const y = (v: number) => M.top + PH - ((v - yMin) / (yMax - yMin || 1)) * PH;

  // Up to 4 date labels: first, last and evenly spaced in between.
  const xLabelIdx = series.length <= 4 ? series.map((_, i) => i) : [0, Math.round((series.length - 1) / 3), Math.round((2 * (series.length - 1)) / 3), series.length - 1];

  const path = series.map((_, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(values[i]).toFixed(1)}`).join(" ");

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement!;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    for (let i = 1; i < series.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setHover(best);
  };

  const h = hover !== null ? series[hover] : null;

  return (
    <div className="chart" ref={wrapRef}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${exerciseName}: heaviest completed set per session, in ${unit}. ${series.length} sessions. Details in the table below.`}>
        <g className="chart-grid">
          {yTicks.map((v) => (
            <line key={v} x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} />
          ))}
        </g>
        <g className="chart-axis">
          {yTicks.map((v) => (
            <text key={v} x={M.left - 10} y={y(v)} textAnchor="end" dominantBaseline="middle">
              {formatWeight(v, unit, unit)}
            </text>
          ))}
          {xLabelIdx.map((i) => (
            <text key={i} x={x(i)} y={H - M.bottom + 20} textAnchor={series.length === 1 ? "middle" : i === 0 ? "start" : i === series.length - 1 ? "end" : "middle"}>
              {formatDate(series[i].date, { month: "short", day: "numeric" })}
            </text>
          ))}
        </g>
        <text className="chart-axis-title" x={-(M.top + PH / 2)} y={14} transform="rotate(-90)" textAnchor="middle">
          Weight ({unit})
        </text>
        <text className="chart-axis-title" x={M.left + PW / 2} y={H - 8} textAnchor="middle">
          Session date
        </text>

        {h && hover !== null && <line className="chart-crosshair" x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + PH} />}
        {series.length > 1 && <path className="chart-line" d={path} />}
        {series.map((t, i) => (
          <circle key={t.sessionId} className={`chart-dot${i === bestIdx && series.length > 1 ? " best" : ""}`} cx={x(i)} cy={y(values[i])} r={hover === i ? 7 : 5.5} />
        ))}
        <rect
          x={M.left - 12}
          y={M.top}
          width={PW + 24}
          height={PH}
          fill="transparent"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {h && hover !== null && (
        <div className="chart-tip" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(values[hover]) / H) * 100}%` }} aria-hidden="true">
          <strong>
            {formatWeight(h.weight, h.unit, unit)} {unit} × {h.reps}
          </strong>
          {formatDate(h.date, { month: "short", day: "numeric", year: "numeric" })}
        </div>
      )}
    </div>
  );
}
