"use client";

import { useMemo, useRef, useState } from "react";
import { CloudError, formatBytes, messageOf, rows, syncWorkouts, useCloud, type Challenge, type Limits } from "@/lib/cloud";
import { formatDate, toDateInput } from "@/lib/format";
import { bestOf, byNewest, topSetSeries } from "@/lib/stats";
import { allExercises, useStore } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { parseReps, parseWeight, toKg } from "@/lib/units";
import { checkVideo, uploadMedia, type CheckedVideo } from "@/lib/upload";
import type { Unit } from "@/lib/types";
import { Recorder } from "./Recorder";

export function VideoUpload({ limits, initialSession, onUploaded }: { limits: Limits; initialSession: string | null; onUploaded: () => void }) {
  const { data } = useStore();
  const exercises = useMemo(() => new Map(allExercises(data).map((e) => [e.id, e])), [data]);
  const sessions = useMemo(() => byNewest(data.sessions), [data.sessions]);
  const challenges = useCloud("joined", async () => {
    const joined = await rows<{ challenges: Challenge }[]>(getSupabase()!.from("challenge_participants").select("challenges(*)"));
    return joined.map((j) => j.challenges);
  });

  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [recording, setRecording] = useState(false);
  const [video, setVideo] = useState<CheckedVideo | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const firstSession = sessions.find((s) => s.id === initialSession);
  const [sessionId, setSessionId] = useState(firstSession?.id ?? "");
  const session = data.sessions.find((s) => s.id === sessionId);
  const [form, setForm] = useState(() => prefill(firstSession?.id ?? "", firstSession?.exercises[0]?.exerciseId ?? ""));

  /** Copy the numbers from the chosen workout so they don't have to be typed twice. */
  function prefill(sid: string, exerciseId: string) {
    const s = data.sessions.find((x) => x.id === sid);
    const top = s ? bestOf(topSetSeries([s], exerciseId)) : null;
    const before = s ? bestOf(topSetSeries(data.sessions.filter((x) => x.startedAt < s.startedAt), exerciseId)) : null;
    const done = s?.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets) ?? [];
    const isPr = !!top && !!before && (toKg(top.weight, top.unit) > toKg(before.weight, before.unit) + 1e-6);
    return {
      exerciseId,
      date: toDateInput(s?.startedAt ?? new Date().toISOString()),
      sets: done.length ? String(done.length) : "",
      reps: top ? String(top.reps) : "",
      weight: top ? String(top.weight) : "",
      unit: (top?.unit ?? data.settings.unit) as Unit,
      isPr,
      notes: "",
      rating: "",
      challengeId: "",
    };
  }
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const take = async (file: Blob | undefined) => {
    if (!file) return;
    setError(null);
    setVideo(null);
    try {
      setVideo(await checkVideo(file, limits));
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const upload = async () => {
    if (!video || progress !== null) return;
    setError(null);
    const weight = parseWeight(form.weight, form.unit);
    const reps = parseReps(form.reps);
    const sets = parseReps(form.sets);
    if (!form.exerciseId) return setError("Choose the exercise in the video.");
    if (!weight.ok) return setError(`Weight: ${weight.error}`);
    if (!reps.ok) return setError(`Reps: ${reps.error}`);
    if (!sets.ok || (sets.value ?? 0) > 100) return setError("Sets: use a whole number up to 100");
    const exercise = exercises.get(form.exerciseId);
    setProgress(0);
    abort.current = new AbortController();
    try {
      // The video points at this workout, so the account needs its own copy of it.
      if (session) await syncWorkouts([session], exercises);
      await uploadMedia({
        file: video.file,
        kind: "video",
        mime: video.mime,
        signal: abort.current.signal,
        onProgress: setProgress,
        details: {
          session_id: session?.id ?? null,
          exercise_id: form.exerciseId,
          exercise_name: exercise?.name ?? "Exercise",
          exercise_group: exercise?.group ?? "Other",
          taken_on: form.date,
          sets: sets.value,
          reps: reps.value,
          weight: weight.value,
          unit: form.unit,
          is_pr: form.isPr,
          notes: form.notes,
          technique_rating: form.rating ? Number(form.rating) : null,
          challenge_id: form.challengeId || null,
        },
      });
      onUploaded();
    } catch (e) {
      setError(messageOf(e));
      // The server throws away files it refuses, so make the user pick another one.
      if (e instanceof CloudError && ["WRONG_CONTENT", "TOO_LONG", "DUPLICATE"].includes(e.code)) setVideo(null);
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  const options = session ? [...new Set(session.exercises.map((e) => e.exerciseId))] : [...exercises.keys()];

  return (
    <section className="card stack" aria-labelledby="add-video">
      <h2 id="add-video">Add a video</h2>
      <p className="muted small">
        Private to you. MP4, MOV or WebM, up to {limits.max_video_seconds} seconds and {formatBytes(limits.max_video_bytes)}.
      </p>
      <div className="row wrap">
        <button className="btn btn-secondary" disabled={busy} onClick={() => setRecording(true)}>Record</button>
        <button className="btn btn-secondary" disabled={busy} onClick={() => fileInput.current?.click()}>Choose a file</button>
        <input
          ref={fileInput}
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          className="visually-hidden"
          tabIndex={-1}
          aria-label="Choose a workout video"
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      {video && (
        <>
          <p className="notice success" role="status">
            Ready: {Math.max(1, Math.round(video.seconds))} seconds, {formatBytes(video.file.size)}
          </p>
          {video.mime === "video/webm" && <p className="muted small">This is a WebM video. You can keep it privately, but it can&rsquo;t be shared to the community.</p>}
          <div className="form-grid">
            <label className="field wide">
              <span className="label">Workout</span>
              <select
                className="select"
                value={sessionId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSessionId(id);
                  setForm((f) => ({ ...prefill(id, data.sessions.find((s) => s.id === id)?.exercises[0]?.exerciseId ?? f.exerciseId), notes: f.notes, rating: f.rating }));
                }}
              >
                <option value="">Not from a logged workout</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatDate(s.startedAt)}: {s.exercises.map((e) => exercises.get(e.exerciseId)?.name ?? "Unknown").join(", ")}
                  </option>
                ))}
              </select>
              {session && <span className="muted small">This workout&rsquo;s sets are copied to your account along with the video.</span>}
            </label>
            <label className="field wide">
              <span className="label">Exercise</span>
              <select className="select" value={form.exerciseId} onChange={(e) => (session ? setForm((f) => ({ ...prefill(sessionId, e.target.value), notes: f.notes, rating: f.rating })) : set("exerciseId", e.target.value))}>
                <option value="">Choose…</option>
                {options.map((id) => (
                  <option key={id} value={id}>{exercises.get(id)?.name ?? "Unknown"}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="label">Weight</span>
              <input className="text-input num" inputMode="decimal" value={form.weight} onChange={(e) => set("weight", e.target.value)} />
            </label>
            <label className="field">
              <span className="label">Unit</span>
              <select className="select" value={form.unit} onChange={(e) => set("unit", e.target.value as Unit)}>
                <option value="kg">kg</option>
                <option value="lb">lb</option>
              </select>
            </label>
            <label className="field">
              <span className="label">Sets</span>
              <input className="text-input num" inputMode="numeric" value={form.sets} onChange={(e) => set("sets", e.target.value)} />
            </label>
            <label className="field">
              <span className="label">Reps</span>
              <input className="text-input num" inputMode="numeric" value={form.reps} onChange={(e) => set("reps", e.target.value)} />
            </label>
            <label className="field">
              <span className="label">Date</span>
              <input className="text-input" type="date" required max={toDateInput(new Date().toISOString())} value={form.date} onChange={(e) => e.target.value && set("date", e.target.value)} />
            </label>
            <label className="field">
              <span className="label">My technique</span>
              <select className="select" value={form.rating} onChange={(e) => set("rating", e.target.value)}>
                <option value="">Not rated</option>
                {RATINGS.map((r, i) => <option key={r} value={i + 1}>{i + 1}: {r}</option>)}
              </select>
            </label>
            {!!challenges.data?.length && (
              <label className="field wide">
                <span className="label">Challenge</span>
                <select className="select" value={form.challengeId} onChange={(e) => set("challengeId", e.target.value)}>
                  <option value="">None</option>
                  {challenges.data.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </label>
            )}
            <label className="field wide">
              <span className="label">Notes</span>
              <textarea className="text-input text-area" maxLength={2000} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
            </label>
          </div>
          <label className="check-row">
            <input type="checkbox" checked={form.isPr} onChange={(e) => set("isPr", e.target.checked)} />
            <span>This is a personal record</span>
          </label>
        </>
      )}

      {error && <div className="notice" role="alert"><div>{error}</div></div>}
      {busy && (
        <div className="stack" style={{ gap: 6 }}>
          <progress className="bar" max={1} value={progress} aria-label="Upload progress" />
          <p className="muted small num" role="status">{progress >= 1 ? "Checking the file…" : `Uploading: ${Math.round(progress * 100)}%`}</p>
        </div>
      )}
      {video && (
        <div className="row wrap">
          <button className="btn btn-primary" disabled={busy} onClick={upload}>{busy ? "Uploading…" : "Upload"}</button>
          {busy && progress < 1 && <button className="btn btn-ghost" onClick={() => abort.current?.abort()}>Pause</button>}
          {!busy && <button className="btn btn-ghost" onClick={() => setVideo(null)}>Discard</button>}
        </div>
      )}
      <Recorder open={recording} maxSeconds={limits.max_video_seconds} onClose={() => setRecording(false)} onDone={(f) => (setRecording(false), void take(f))} />
    </section>
  );
}

export const RATINGS = ["Needs work", "Getting there", "Solid", "Good", "Very good"] as const;
