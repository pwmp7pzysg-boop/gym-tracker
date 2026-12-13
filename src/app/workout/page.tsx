"use client";

import { Ready } from "@/components/Ready";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { actions, allExercises, newId, useStore } from "@/lib/store";
import { formatTime, plural } from "@/lib/format";
import { ExerciseEditor, hasLoggedSets, nextSet } from "@/components/ExerciseEditor";
import { ExercisePicker } from "@/components/ExercisePicker";
import { ConfirmDialog } from "@/components/Modal";
import { IconBack, IconBolt, IconPlus } from "@/components/icons";

function scrollToCard(id: string, block: ScrollLogicalPosition = "nearest") {
  requestAnimationFrame(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(`ex-${id}`)?.scrollIntoView({ block, behavior: reduce ? "auto" : "smooth" });
  });
}

export default function WorkoutPage() {
  return (
    <Ready>
      <WorkoutPageContent />
    </Ready>
  );
}

function WorkoutPageContent() {
  const router = useRouter();
  const { data } = useStore();
  const draft = data.draft;
  const unit = data.settings.unit;
  const exercises = useMemo(() => allExercises(data), [data]);
  const exerciseMap = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const finishing = useRef(false);

  if (saving) {
    return (
      <div className="loading" role="status">
        Saving workout…
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="page">
        <div className="card empty">
          <div className="empty-icon">
            <IconBolt />
          </div>
          <h1 style={{ fontSize: 24 }}>No workout in progress</h1>
          <p className="muted">Start one and your sets save as you log them.</p>
          <div className="row wrap" style={{ justifyContent: "center", marginTop: 8 }}>
            <Link href="/" className="btn btn-secondary">
              Back to Today
            </Link>
            <button className="btn btn-primary" onClick={() => actions.startWorkout()}>
              <IconPlus /> Start workout
            </button>
          </div>
        </div>
      </div>
    );
  }

  const active = draft.exercises.find((e) => e.id === activeId) ?? draft.exercises.at(-1) ?? null;
  const activeName = active ? exerciseMap.get(active.exerciseId)?.name : null;
  const done = draft.exercises.reduce((n, e) => n + e.sets.filter((s) => s.completed).length, 0);
  const unchecked = draft.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.completed && (s.weight !== null || s.reps !== null)).length, 0);

  const addExercise = (exerciseId: string) => {
    const id = newId("sx");
    actions.updateDraft((d) => {
      const ex = { id, exerciseId, sets: [] as never[] };
      return { ...d, exercises: [...d.exercises, { ...ex, sets: [nextSet(ex, data.sessions, unit)] }] };
    });
    setActiveId(id);
    setPickerOpen(false);
    scrollToCard(id, "center");
  };

  const addSetToActive = () => {
    if (!active) return;
    actions.updateDraft((d) => ({
      ...d,
      exercises: d.exercises.map((e) => (e.id === active.id ? { ...e, sets: [...e.sets, nextSet(e, data.sessions, unit)] } : e)),
    }));
    scrollToCard(active.id, "end");
  };

  const finish = () => {
    if (finishing.current) return;
    finishing.current = true;
    const result = actions.finishWorkout(draft.id);
    if (!result.ok) {
      finishing.current = false;
      setConfirmFinish(false);
      setFinishError(result.error);
      return;
    }
    setSaving(true);
    router.replace(`/history/${result.sessionId}`);
  };

  const discard = () => {
    actions.discardDraft();
    router.push("/");
  };

  return (
    <>
      <div className="page with-action-bar">
        <div className="workout-head">
          <Link href="/" className="btn btn-ghost btn-sm" style={{ marginLeft: -12 }}>
            <IconBack /> Today
          </Link>
          <button className="btn btn-danger-quiet btn-sm" onClick={() => (hasLoggedSets(draft.exercises) ? setConfirmDiscard(true) : discard())}>
            Discard
          </button>
        </div>
        <div className="page-head" style={{ paddingTop: 0 }}>
          <p className="eyebrow">Started {formatTime(draft.startedAt)} · saved automatically</p>
          <h1>Workout</h1>
          <p className="muted num" aria-live="polite">
            {plural(draft.exercises.length, "exercise")} · {plural(done, "set")} done
          </p>
        </div>

        {finishError && (
          <div className="notice" role="alert">
            <div>{finishError}</div>
          </div>
        )}

        {draft.exercises.length === 0 ? (
          <div className="card empty">
            <h2>Add your first exercise</h2>
            <p className="muted">Pick from the list or create your own.</p>
          </div>
        ) : (
          <ExerciseEditor
            exercises={draft.exercises}
            onChange={(next) => {
              setFinishError(null);
              actions.updateDraft((d) => ({ ...d, exercises: next }));
            }}
            history={data.sessions}
            exerciseMap={exerciseMap}
            displayUnit={unit}
            activeId={active?.id}
            onActivate={setActiveId}
          />
        )}

        <button className="btn btn-secondary btn-lg btn-block" onClick={() => setPickerOpen(true)}>
          <IconPlus /> Add exercise
        </button>
      </div>

      <div className="action-bar">
        <div className="action-bar-inner">
          {active ? (
            <button className="btn btn-primary btn-lg" onClick={addSetToActive} aria-label={`Add set to ${activeName}`}>
              <IconPlus />
              <span>Add set{activeName ? ` · ${activeName}` : ""}</span>
            </button>
          ) : (
            <button className="btn btn-primary btn-lg" onClick={() => setPickerOpen(true)}>
              <IconPlus /> Add exercise
            </button>
          )}
          <button
            className="btn btn-lg"
            style={{ background: "var(--text)", color: "#fff" }}
            onClick={() => {
              setFinishError(null);
              if (done === 0) setFinishError("Complete at least one set before finishing. Tap the check after each set.");
              else setConfirmFinish(true);
            }}
          >
            Finish
          </button>
        </div>
      </div>

      <ExercisePicker
        open={pickerOpen}
        exercises={exercises}
        onClose={() => setPickerOpen(false)}
        onPick={addExercise}
        onCreate={(name) => addExercise(actions.addCustomExercise(name).id)}
      />

      <ConfirmDialog
        open={confirmFinish}
        title="Finish workout?"
        tone="primary"
        message={
          <>
            {plural(done, "completed set")} will be saved.
            {unchecked > 0 && ` ${plural(unchecked, "unchecked set")} will be left out.`}
          </>
        }
        confirmLabel="Finish & save"
        cancelLabel="Keep going"
        onCancel={() => setConfirmFinish(false)}
        onConfirm={finish}
      />

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard workout?"
        message="The sets you've logged in this workout will be deleted. This can't be undone."
        confirmLabel="Discard"
        cancelLabel="Keep workout"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={discard}
      />
    </>
  );
}
