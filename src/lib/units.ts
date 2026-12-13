import type { Unit } from "./types";

export const LB_PER_KG = 2.20462262185;

export const MAX_WEIGHT: Record<Unit, number> = { kg: 1000, lb: 2200 };
export const MAX_REPS = 999;

export function toKg(weight: number, unit: Unit): number {
  return unit === "kg" ? weight : weight / LB_PER_KG;
}

/** Convert for display. Exact when the units match, so original entries are shown unchanged. */
export function convert(weight: number, from: Unit, to: Unit): number {
  if (from === to) return weight;
  return to === "kg" ? weight / LB_PER_KG : weight * LB_PER_KG;
}

/** Round converted values to a sensible plate precision (0.1). */
export function roundWeight(n: number): number {
  return Math.round(n * 10) / 10;
}

export function formatWeight(weight: number, from: Unit, to: Unit): string {
  const v = from === to ? weight : roundWeight(convert(weight, from, to));
  return String(Number(v.toFixed(2)));
}

export type FieldResult = { ok: true; value: number | null } | { ok: false; error: string };

/** Parse a weight field. Empty means "not filled in yet". Accepts "," as decimal separator. */
export function parseWeight(raw: string, unit: Unit): FieldResult {
  const s = raw.trim().replace(",", ".");
  if (s === "") return { ok: true, value: null };
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return { ok: false, error: "Use a number, up to 2 decimals" };
  const n = Number(s);
  if (n > MAX_WEIGHT[unit]) return { ok: false, error: `Max ${MAX_WEIGHT[unit]} ${unit}` };
  return { ok: true, value: n };
}

export function parseReps(raw: string): FieldResult {
  const s = raw.trim();
  if (s === "") return { ok: true, value: null };
  if (!/^\d+$/.test(s)) return { ok: false, error: "Whole reps only" };
  const n = Number(s);
  if (n < 1) return { ok: false, error: "At least 1 rep" };
  if (n > MAX_REPS) return { ok: false, error: `Max ${MAX_REPS}` };
  return { ok: true, value: n };
}
