import { toKg } from "./units";
import type { Session, SetEntry, Unit } from "./types";

export interface TopSet {
  sessionId: string;
  date: string; // ISO
  weight: number;
  unit: Unit;
  reps: number;
  kg: number;
}

type DoneSet = SetEntry & { weight: number; reps: number; completed: true };

function isDone(s: SetEntry): s is DoneSet {
  return s.completed && s.weight !== null && s.reps !== null;
}

/** Heavier wins; at equal weight more reps wins. Weights compared in kg with tolerance for conversion noise. */
function better(a: { kg: number; reps: number }, b: { kg: number; reps: number }): boolean {
  if (Math.abs(a.kg - b.kg) > 1e-6) return a.kg > b.kg;
  return a.reps > b.reps;
}

export function byNewest(sessions: Session[]): Session[] {
  return [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function completedSets(session: Session): number {
  return session.exercises.reduce((n, ex) => n + ex.sets.filter(isDone).length, 0);
}

export function startOfWeek(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - day);
  return d;
}

export function sessionsThisWeek(sessions: Session[], now = new Date()): number {
  const start = startOfWeek(now).getTime();
  return sessions.filter((s) => new Date(s.startedAt).getTime() >= start).length;
}

/** Heaviest completed set per session for one exercise, oldest first. */
export function topSetSeries(sessions: Session[], exerciseId: string): TopSet[] {
  const out: TopSet[] = [];
  for (const s of sessions) {
    let top: TopSet | null = null;
    for (const ex of s.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      for (const set of ex.sets) {
        if (!isDone(set)) continue;
        const cand: TopSet = {
          sessionId: s.id,
          date: s.startedAt,
          weight: set.weight,
          unit: set.unit,
          reps: set.reps,
          kg: toKg(set.weight, set.unit),
        };
        if (!top || better(cand, top)) top = cand;
      }
    }
    if (top) out.push(top);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function bestOf(series: TopSet[]): TopSet | null {
  let best: TopSet | null = null;
  for (const t of series) if (!best || better(t, best)) best = t;
  return best;
}

export interface PersonalRecord extends TopSet {
  exerciseId: string;
}

/** Best set ever for every exercise with completed sets, most recently set first. */
export function personalRecords(sessions: Session[]): PersonalRecord[] {
  const ids = new Set(sessions.flatMap((s) => s.exercises.map((e) => e.exerciseId)));
  const out: PersonalRecord[] = [];
  for (const id of ids) {
    const best = bestOf(topSetSeries(sessions, id));
    if (best) out.push({ ...best, exerciseId: id });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Completed sets from the most recent saved session that included this exercise. */
export function lastPerformance(sessions: Session[], exerciseId: string): { date: string; sets: DoneSet[] } | null {
  for (const s of byNewest(sessions)) {
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.filter(isDone));
    if (sets.length) return { date: s.startedAt, sets };
  }
  return null;
}

export function exerciseIdsWithData(sessions: Session[]): string[] {
  return [...new Set(sessions.flatMap((s) => s.exercises.filter((e) => e.sets.some(isDone)).map((e) => e.exerciseId)))];
}
