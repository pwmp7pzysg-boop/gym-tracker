"use client";

import { useState } from "react";
import { newId } from "@/lib/store";
import { lastPerformance } from "@/lib/stats";
import { formatDate } from "@/lib/format";
import { formatWeight } from "@/lib/units";
import type { Exercise, Session, SessionExercise, SetEntry, Unit } from "@/lib/types";
import { ConfirmDialog } from "./Modal";
import { SetRow } from "./SetRow";
import { IconPlus, IconTrash } from "./icons";

/** A new set pre-filled from the previous set in this workout, else from last time. Never pre-completed. */
export function nextSet(ex: SessionExercise, history: Session[], unit: Unit): SetEntry {
  const prev = ex.sets.at(-1);
  if (prev) return { id: newId("set"), weight: prev.weight, unit: prev.unit, reps: prev.reps, completed: false };
  const last = lastPerformance(history, ex.exerciseId)?.sets[0];
  if (last) return { id: newId("set"), weight: last.weight, unit: last.unit, reps: last.reps, completed: false };
  return { id: newId("set"), weight: null, unit, reps: null, completed: false };
}

export function hasLoggedSets(exercises: SessionExercise[]) {
  return exercises.some((ex) => ex.sets.some((s) => s.completed || s.weight !== null || s.reps !== null));
}

interface Props {
  exercises: SessionExercise[];
  onChange: (next: SessionExercise[]) => void;
  /** Saved sessions other than the one being edited, for "last time" hints. */
  history: Session[];
  exerciseMap: Map<string, Exercise>;
  displayUnit: Unit;
  activeId?: string | null;
  onActivate?: (sessionExerciseId: string) => void;
}

export function ExerciseEditor({ exercises, onChange, history, exerciseMap, displayUnit, activeId, onActivate }: Props) {
  const [pendingRemove, setPendingRemove] = useState<SessionExercise | null>(null);

  const update = (id: string, fn: (ex: SessionExercise) => SessionExercise) =>
    onChange(exercises.map((ex) => (ex.id === id ? fn(ex) : ex)));

  const remove = (id: string) => onChange(exercises.filter((ex) => ex.id !== id));

  return (
    <>
      {exercises.map((ex) => {
        const name = exerciseMap.get(ex.exerciseId)?.name ?? "Unknown exercise";
        const last = lastPerformance(history, ex.exerciseId);
        const headingId = `h-${ex.id}`;
        return (
          <section
            key={ex.id}
            id={`ex-${ex.id}`}
            className={`exercise-card${activeId === ex.id ? " active" : ""}`}
            aria-labelledby={headingId}
            onFocusCapture={() => onActivate?.(ex.id)}
          >
            <header>
              <h3 id={headingId}>{name}</h3>
              <button
                type="button"
                className="remove"
                aria-label={`Remove ${name}`}
                onClick={() => (ex.sets.some((s) => s.weight !== null || s.reps !== null) ? setPendingRemove(ex) : remove(ex.id))}
              >
                <IconTrash />
              </button>
            </header>
            {last && (
              <p className="last-time num">
                Last time · {formatDate(last.date, { month: "short", day: "numeric" })}:{" "}
                {last.sets
                  .slice(0, 4)
                  .map((s) => `${formatWeight(s.weight, s.unit, displayUnit)} × ${s.reps}`)
                  .join(", ")}
                {last.sets.length > 4 ? ` +${last.sets.length - 4}` : ""} {displayUnit}
              </p>
            )}
            {ex.sets.length > 0 && (
              <div className="sets">
                <div className="set-grid set-head" aria-hidden="true">
                  <span>Set</span>
                  <span style={{ textAlign: "center" }}>{displayUnit}</span>
                  <span style={{ textAlign: "center" }}>Reps</span>
                  <span style={{ textAlign: "center" }}>Done</span>
                  <span />
                </div>
                {ex.sets.map((s, i) => (
                  <SetRow
                    key={`${s.id}-${displayUnit}`}
                    index={i}
                    set={s}
                    exerciseName={name}
                    displayUnit={displayUnit}
                    onChange={(next) => update(ex.id, (e) => ({ ...e, sets: e.sets.map((x) => (x.id === s.id ? next : x)) }))}
                    onRemove={() => update(ex.id, (e) => ({ ...e, sets: e.sets.filter((x) => x.id !== s.id) }))}
                  />
                ))}
              </div>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={() => {
                onActivate?.(ex.id);
                update(ex.id, (e) => ({ ...e, sets: [...e.sets, nextSet(e, history, displayUnit)] }));
              }}
            >
              <IconPlus /> Add set
            </button>
          </section>
        );
      })}

      <ConfirmDialog
        open={pendingRemove !== null}
        title="Remove exercise?"
        message={`${exerciseMap.get(pendingRemove?.exerciseId ?? "")?.name ?? "This exercise"} and its logged sets will be removed from this workout.`}
        confirmLabel="Remove"
        onCancel={() => setPendingRemove(null)}
        onConfirm={() => {
          if (pendingRemove) remove(pendingRemove.id);
          setPendingRemove(null);
        }}
      />
    </>
  );
}
