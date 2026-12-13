"use client";

import { useMemo, useState } from "react";
import type { Exercise } from "@/lib/types";
import { Modal } from "./Modal";
import { IconPlus } from "./icons";

interface Props {
  open: boolean;
  exercises: Exercise[];
  onClose: () => void;
  onPick: (exerciseId: string) => void;
  onCreate: (name: string) => void;
}

export function ExercisePicker({ open, exercises, onClose, onPick, onCreate }: Props) {
  return (
    <Modal open={open} onClose={onClose} title="Add exercise" hideTitle>
      <PickerBody exercises={exercises} onClose={onClose} onPick={onPick} onCreate={onCreate} />
    </Modal>
  );
}

function PickerBody({ exercises, onClose, onPick, onCreate }: Omit<Props, "open">) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const groups = useMemo(() => {
    const filtered = exercises.filter((e) => !q || e.name.toLowerCase().includes(q));
    const map = new Map<string, Exercise[]>();
    for (const e of filtered) map.set(e.group, [...(map.get(e.group) ?? []), e]);
    return [...map.entries()];
  }, [exercises, q]);

  const exact = exercises.some((e) => e.name.toLowerCase() === q);
  const canCreate = q.length >= 2 && !exact;

  return (
    <div className="picker">
      <div className="picker-head">
        <div className="row between">
          <h2 aria-hidden="true">Add exercise</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
        </div>
        <label className="visually-hidden" htmlFor="exercise-search">
          Search or create an exercise
        </label>
        <input
          id="exercise-search"
          className="text-input"
          type="search"
          placeholder="Search or name a new exercise"
          autoComplete="off"
          enterKeyHint="go"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const match = exercises.find((x) => x.name.toLowerCase() === q);
            if (match) onPick(match.id);
            else if (canCreate) onCreate(query);
          }}
        />
      </div>
      <div className="picker-list">
        {canCreate && (
          <button className="picker-item create" onClick={() => onCreate(query)}>
            <span>Create “{query.trim()}”</span>
            <IconPlus width={20} height={20} />
          </button>
        )}
        {groups.map(([group, items]) => (
          <div key={group} role="group" aria-label={group}>
            <div className="picker-group" aria-hidden="true">
              {group}
            </div>
            {items.map((e) => (
              <button key={e.id} className="picker-item" onClick={() => onPick(e.id)}>
                {e.name}
              </button>
            ))}
          </div>
        ))}
        {groups.length === 0 && !canCreate && <p className="muted" style={{ padding: 12 }}>Type at least two letters to create a custom exercise.</p>}
      </div>
    </div>
  );
}
