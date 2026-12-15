import { toDateInput } from "./format";
import { exerciseIdsWithData, topSetSeries } from "./stats";
import { formatWeight, toKg } from "./units";
import type { Exercise, Session, Unit } from "./types";

export interface Achievement {
  id: string;
  title: string;
  /** What it takes, shown while locked. */
  rule: string;
  /** Big figure on the card. */
  figure: string;
  detail: string;
  /** yyyy-mm-dd when earned, or null while locked. */
  earnedOn: string | null;
  progress: { now: number; goal: number } | null;
}

const dayNumber = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / 86400000);

/** Milestones worked out from saved workouts. Nothing is awarded that the log doesn't show. */
export function achievements(sessions: Session[], exercises: Map<string, Exercise>, unit: Unit): Achievement[] {
  const ordered = [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const days = [...new Set(ordered.map((s) => toDateInput(s.startedAt)))].sort();

  let run = 0;
  let bestRun = 0;
  let weekOn: string | null = null;
  days.forEach((d, i) => {
    run = i > 0 && dayNumber(d) - dayNumber(days[i - 1]) === 1 ? run + 1 : 1;
    bestRun = Math.max(bestRun, run);
    if (run === 7 && !weekOn) weekOn = d;
  });

  let monthBest = 0;
  let monthOn: string | null = null;
  days.forEach((d, i) => {
    const inWindow = days.slice(0, i + 1).filter((x) => dayNumber(d) - dayNumber(x) < 30).length;
    monthBest = Math.max(monthBest, inWindow);
    if (inWindow >= 12 && !monthOn) monthOn = d;
  });

  // Latest time an exercise's earlier best was beaten. A first-ever attempt isn't a record.
  let pr: { date: string; name: string; weight: number; unit: Unit; reps: number } | null = null;
  for (const id of exerciseIdsWithData(sessions)) {
    let best: { kg: number; reps: number } | null = null;
    for (const t of topSetSeries(sessions, id)) {
      const kg = toKg(t.weight, t.unit);
      const beats = best && (kg > best.kg + 1e-6 || (Math.abs(kg - best.kg) <= 1e-6 && t.reps > best.reps));
      if (beats && (!pr || t.date > pr.date)) pr = { date: t.date, name: exercises.get(id)?.name ?? "Exercise", weight: t.weight, unit: t.unit, reps: t.reps };
      if (!best || beats) best = { kg, reps: t.reps };
    }
  }

  const on = (s: Session | undefined) => (s ? toDateInput(s.startedAt) : null);
  return [
    { id: "first-workout", title: "First workout", rule: "Finish one workout", figure: "1", detail: "The first one is in the log", earnedOn: on(ordered[0]), progress: null },
    { id: "streak-7", title: "Seven-day streak", rule: "Train seven days in a row", figure: "7", detail: "Seven days in a row", earnedOn: weekOn, progress: { now: Math.min(bestRun, 7), goal: 7 } },
    { id: "consistency-30", title: "30-day consistency", rule: "Train on 12 days within any 30", figure: "30", detail: "12 training days in 30", earnedOn: monthOn, progress: { now: Math.min(monthBest, 12), goal: 12 } },
    {
      id: "new-pr",
      title: "New personal record",
      rule: "Beat your earlier best on any exercise",
      figure: pr ? `${formatWeight(pr.weight, pr.unit, unit)} ${unit}` : "PR",
      detail: pr ? `${pr.name} × ${pr.reps}` : "",
      earnedOn: pr ? toDateInput(pr.date) : null,
      progress: null,
    },
    { id: "workouts-100", title: "100 workouts", rule: "Finish 100 workouts", figure: "100", detail: "One hundred workouts logged", earnedOn: on(ordered[99]), progress: { now: Math.min(ordered.length, 100), goal: 100 } },
  ];
}

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", system-ui, sans-serif';

/** Draw a 1080 × 1350 card. Only what's passed in appears on it. */
export function drawCard(a: Achievement, name: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext("2d")!;
  const text = (s: string, y: number, size: number, weight: number, color: string) => {
    g.fillStyle = color;
    let px = size;
    do {
      g.font = `${weight} ${px}px ${FONT}`;
      px -= 4;
    } while (g.measureText(s).width > 900 && px > 24);
    g.fillText(s, 90, y);
  };
  g.fillStyle = "#1c1c1e";
  g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = "#c2410c";
  g.fillRect(0, 0, 1080, 560);
  // A loaded barbell, seen from the front.
  g.fillStyle = "#f5f3ee";
  g.fillRect(90, 268, 900, 20);
  for (const [x, w, h] of [[170, 46, 300], [232, 38, 220], [286, 26, 130], [864, 46, 300], [810, 38, 220], [768, 26, 130]] as const) {
    g.beginPath();
    g.roundRect(x, 278 - h / 2, w, h, 12);
    g.fill();
  }
  g.textBaseline = "alphabetic";
  text(a.figure, 800, 210, 700, "#ffffff");
  text(a.title, 910, 72, 700, "#ffffff");
  text(a.detail, 980, 44, 500, "#cfcac2");
  const date = a.earnedOn ? new Date(`${a.earnedOn}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "";
  text([name, date].filter(Boolean).join("  ·  "), 1200, 38, 600, "#ffffff");
  text("Setline", 1260, 34, 700, "#f0a37f");
  return c;
}
