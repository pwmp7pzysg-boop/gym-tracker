import { toDateInput } from "./format";
import { byNewest } from "./stats";
import type { Exercise, Session } from "./types";

/** Quote a cell, and stop spreadsheet apps from running text that starts like a formula. */
function cell(v: string | number): string {
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return `"${s.replace(/"/g, '""')}"`;
}

export function reportCsv(sessions: Session[], exercises: Map<string, Exercise>): string {
  const lines = [`Setline workout report`, `Created,${toDateInput(new Date().toISOString())}`, `Workouts,${sessions.length}`, "", "Date,Exercise,Group,Set,Weight,Unit,Reps"];
  for (const s of byNewest(sessions))
    for (const ex of s.exercises)
      ex.sets.forEach((x, i) => {
        if (!x.completed || x.weight === null || x.reps === null) return;
        const e = exercises.get(ex.exerciseId);
        lines.push([toDateInput(s.startedAt), e?.name ?? "Unknown", e?.group ?? "", i + 1, x.weight, x.unit, x.reps].map(cell).join(","));
      });
  return lines.join("\r\n") + "\r\n";
}
