"use client";

import { useState } from "react";
import { formatWeight, parseReps, parseWeight } from "@/lib/units";
import type { SetEntry, Unit } from "@/lib/types";
import { IconCheck, IconX } from "./icons";

interface Props {
  index: number;
  set: SetEntry;
  exerciseName: string;
  displayUnit: Unit;
  onChange: (next: SetEntry) => void;
  onRemove: () => void;
}

/**
 * One set. Keeps the raw text locally so partial input ("62.") types naturally.
 * A weight is only rewritten (in the display unit) when the user edits it, so
 * switching units never changes what was originally logged.
 * Parent must key this by set id + display unit so it re-reads values after a unit switch.
 */
export function SetRow({ index, set, exerciseName, displayUnit, onChange, onRemove }: Props) {
  const [weightRaw, setWeightRaw] = useState(set.weight === null ? "" : formatWeight(set.weight, set.unit, displayUnit));
  const [repsRaw, setRepsRaw] = useState(set.reps === null ? "" : String(set.reps));
  const [weightErr, setWeightErr] = useState<string | null>(null);
  const [repsErr, setRepsErr] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const n = index + 1;
  const label = `${exerciseName} set ${n}`;
  const errId = `err-${set.id}`;
  const message = weightErr ?? repsErr ?? hint;

  return (
    <div className={`set-grid set-row${set.completed ? " done" : ""}`} role="group" aria-label={label}>
      <span className="set-index num" aria-hidden="true">
        {n}
      </span>
      <input
        className="num-input"
        inputMode="decimal"
        enterKeyHint="next"
        autoComplete="off"
        placeholder="0"
        aria-label={`${label} weight in ${displayUnit}`}
        aria-invalid={weightErr ? true : undefined}
        aria-describedby={message ? errId : undefined}
        value={weightRaw}
        onChange={(e) => {
          const raw = e.target.value;
          setWeightRaw(raw);
          setHint(null);
          const r = parseWeight(raw, displayUnit);
          if (!r.ok) {
            setWeightErr(r.error);
            if (set.weight !== null || set.completed) onChange({ ...set, weight: null, completed: false });
            return;
          }
          setWeightErr(null);
          onChange({ ...set, weight: r.value, unit: displayUnit, completed: r.value === null ? false : set.completed });
        }}
      />
      <input
        className="num-input"
        inputMode="numeric"
        pattern="[0-9]*"
        enterKeyHint="done"
        autoComplete="off"
        placeholder="0"
        aria-label={`${label} reps`}
        aria-invalid={repsErr ? true : undefined}
        aria-describedby={message ? errId : undefined}
        value={repsRaw}
        onChange={(e) => {
          const raw = e.target.value;
          setRepsRaw(raw);
          setHint(null);
          const r = parseReps(raw);
          if (!r.ok) {
            setRepsErr(r.error);
            if (set.reps !== null || set.completed) onChange({ ...set, reps: null, completed: false });
            return;
          }
          setRepsErr(null);
          onChange({ ...set, reps: r.value, completed: r.value === null ? false : set.completed });
        }}
      />
      <button
        type="button"
        className="check"
        aria-pressed={set.completed}
        aria-label={`Mark ${label} complete`}
        onClick={() => {
          if (!set.completed && (set.weight === null || set.reps === null)) {
            setHint(set.weight === null ? "Enter a weight (0 for bodyweight) first" : "Enter reps first");
            return;
          }
          setHint(null);
          onChange({ ...set, completed: !set.completed });
        }}
      >
        <IconCheck />
      </button>
      <button type="button" className="remove" aria-label={`Remove ${label}`} onClick={onRemove}>
        <IconX />
      </button>
      {message && (
        <p className="field-error" id={errId} role="status">
          {message}
        </p>
      )}
    </div>
  );
}
