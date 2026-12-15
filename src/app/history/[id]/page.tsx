"use client";

import { Ready } from "@/components/Ready";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { actions, allExercises, newId, useStore } from "@/lib/store";
import { completedSets } from "@/lib/stats";
import { formatDate, formatDuration, formatTime, plural, toDateInput } from "@/lib/format";
import { formatWeight } from "@/lib/units";
import type { Session } from "@/lib/types";
import { ExerciseEditor, nextSet } from "@/components/ExerciseEditor";
import { ExercisePicker } from "@/components/ExercisePicker";
import { ConfirmDialog } from "@/components/Modal";
import { IconBack, IconPlus, IconTrash, IconVideo } from "@/components/icons";

/** Move a session to another calendar day, keeping its time of day and duration. */
function withDate(s: Session, ymd: string): Session {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return s;
  const start = new Date(s.startedAt);
  const moved = new Date(start);
  moved.setFullYear(y, m - 1, d);
  const delta = moved.getTime() - start.getTime();
  return {
    ...s,
    startedAt: moved.toISOString(),
    finishedAt: new Date(new Date(s.finishedAt).getTime() + delta).toISOString(),
  };
}

export default function SessionPage() {
  return (
    <Ready>
      <SessionPageContent />
    </Ready>
  );
}

function SessionPageContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data } = useStore();
  const unit = data.settings.unit;
  const exercises = useMemo(() => allExercises(data), [data]);
  const exerciseMap = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const session = data.sessions.find((s) => s.id === id);
  const others = useMemo(() => data.sessions.filter((s) => s.id !== id), [data.sessions, id]);

  const [editing, setEditing] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!session) {
    return (
      <div className="page">
        <div className="card empty">
          <h1 style={{ fontSize: 24 }}>Workout not found</h1>
          <p className="muted">It may have been deleted.</p>
          <Link href="/history" className="btn btn-secondary" style={{ marginTop: 8 }}>
            Back to History
          </Link>
        </div>
      </div>
    );
  }

  const save = () => {
    if (!editing) return;
    const cleaned = editing.exercises
      .map((ex) => ({ ...ex, sets: ex.sets.filter((s) => s.completed) }))
      .filter((ex) => ex.sets.length > 0);
    if (cleaned.length === 0) {
      setError("A workout needs at least one completed set. Delete it instead if you don't want to keep it.");
      return;
    }
    actions.updateSession({ ...editing, exercises: cleaned });
    setEditing(null);
    setError(null);
  };

  if (editing) {
    return (
      <>
        <div className="page">
          <div className="workout-head">
            <button className="btn btn-ghost btn-sm" style={{ marginLeft: -12 }} onClick={() => (setEditing(null), setError(null))}>
              Cancel
            </button>
            <button className="btn btn-primary btn-sm" onClick={save}>
              Save changes
            </button>
          </div>
          <div className="page-head" style={{ paddingTop: 0 }}>
            <h1>Edit workout</h1>
            <p className="muted">Only checked sets are kept.</p>
          </div>
          {error && (
            <div className="notice" role="alert">
              <div>{error}</div>
            </div>
          )}
          <div className="card stack">
            <label className="label" htmlFor="session-date">
              Date
            </label>
            <input
              id="session-date"
              type="date"
              className="text-input"
              value={toDateInput(editing.startedAt)}
              max={toDateInput(new Date().toISOString())}
              onChange={(e) => setEditing(withDate(editing, e.target.value))}
            />
          </div>
          <ExerciseEditor
            exercises={editing.exercises}
            onChange={(next) => (setError(null), setEditing({ ...editing, exercises: next }))}
            history={others}
            exerciseMap={exerciseMap}
            displayUnit={unit}
          />
          <button className="btn btn-secondary btn-lg btn-block" onClick={() => setPickerOpen(true)}>
            <IconPlus /> Add exercise
          </button>
          <button className="btn btn-primary btn-lg btn-block" onClick={save}>
            Save changes
          </button>
        </div>
        <ExercisePicker
          open={pickerOpen}
          exercises={exercises}
          onClose={() => setPickerOpen(false)}
          onPick={(exerciseId) => {
            const ex = { id: newId("sx"), exerciseId, sets: [] as never[] };
            setEditing({ ...editing, exercises: [...editing.exercises, { ...ex, sets: [nextSet(ex, others, unit)] }] });
            setPickerOpen(false);
          }}
          onCreate={(name) => {
            const created = actions.addCustomExercise(name);
            const ex = { id: newId("sx"), exerciseId: created.id, sets: [] as never[] };
            setEditing({ ...editing, exercises: [...editing.exercises, { ...ex, sets: [nextSet(ex, others, unit)] }] });
            setPickerOpen(false);
          }}
        />
      </>
    );
  }

  return (
    <div className="page">
      <div className="workout-head">
        <Link href="/history" className="btn btn-ghost btn-sm" style={{ marginLeft: -12 }}>
          <IconBack /> History
        </Link>
        <button className="btn btn-secondary btn-sm" onClick={() => setEditing(structuredClone(session))}>
          Edit
        </button>
      </div>
      <div className="page-head" style={{ paddingTop: 0 }}>
        <p className="eyebrow">
          {formatTime(session.startedAt)} · {formatDuration(session.startedAt, session.finishedAt)}
        </p>
        <h1>{formatDate(session.startedAt, { weekday: "long", month: "long", day: "numeric" })}</h1>
        <p className="muted">
          {plural(session.exercises.length, "exercise")} · {plural(completedSets(session), "set")}
        </p>
      </div>

      <div className="card stack-lg">
        {session.exercises.map((ex) => (
          <div key={ex.id} className="detail-exercise">
            <h2 style={{ fontSize: 17 }}>{exerciseMap.get(ex.exerciseId)?.name ?? "Unknown exercise"}</h2>
            <ol className="set-chips" aria-label="Sets">
              {ex.sets.map((s) => (
                <li key={s.id}>
                  {s.weight !== null ? formatWeight(s.weight, s.unit, unit) : "–"} {unit} × {s.reps ?? "–"}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>

      <Link href={`/videos?session=${encodeURIComponent(session.id)}`} className="btn btn-secondary btn-block">
        <IconVideo /> Add a video of this workout
      </Link>

      <button className="btn btn-danger-quiet btn-block" onClick={() => setConfirmDelete(true)}>
        <IconTrash /> Delete workout
      </button>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this workout?"
        message={`${formatDate(session.startedAt)} with ${plural(completedSets(session), "set")} will be removed from History, Progress and your records. This can't be undone.`}
        confirmLabel="Delete"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          router.replace("/history");
          actions.deleteSession(session.id);
        }}
      />
    </div>
  );
}
