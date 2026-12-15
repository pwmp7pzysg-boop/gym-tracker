"use client";

import { useState } from "react";
import { CloudError, media, messageOf, type MediaItem } from "@/lib/cloud";
import { formatDate } from "@/lib/format";
import { getSupabase } from "@/lib/supabase";
import { formatWeight } from "@/lib/units";
import type { Unit } from "@/lib/types";
import { ConfirmDialog } from "./Modal";
import { PrivateVideo } from "./PrivateMedia";
import { ShareDialog } from "./ShareDialog";
import { RATINGS } from "./VideoUpload";

export function liftLine(v: { sets: number | null; reps: number | null; weight: number | null; unit: Unit | null }, show: Unit): string {
  const w = v.weight !== null && v.unit ? `${formatWeight(v.weight, v.unit, show)} ${show}` : null;
  const r = v.reps !== null ? `${v.reps} ${v.reps === 1 ? "rep" : "reps"}` : null;
  const s = v.sets !== null ? `${v.sets} ${v.sets === 1 ? "set" : "sets"}` : null;
  return [w, r, s].filter(Boolean).join(" · ");
}

export function Visibility({ v }: { v: MediaItem["visibility"] }) {
  return <span className={`pill ${v === "private" ? "status-none" : ""}`}>{v === "private" ? "Private" : v === "in_review" ? "Waiting for review" : "Public copy"}</span>;
}

export function VideoCard({ item, unit, onChanged }: { item: MediaItem; unit: Unit; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState(item.notes ?? "");
  const [rating, setRating] = useState(item.technique_rating ? String(item.technique_rating) : "");
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (job: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await job();
      onChanged();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const saveNotes = () =>
    run(async () => {
      const { error } = await getSupabase()!.from("media_items").update({ notes: notes.trim() || null, technique_rating: rating ? Number(rating) : null }).eq("id", item.id);
      if (error) throw new CloudError("Couldn't save your notes. Try again.");
      setEditing(false);
    });

  return (
    <li className="card media-card">
      <PrivateVideo item={item} label={`${item.exercise_name ?? "Workout"} video from ${formatDate(`${item.taken_on}T12:00:00`)}`} />
      <div className="stack" style={{ gap: 6 }}>
        <div className="row between wrap">
          <h3>{item.exercise_name ?? "Workout"}</h3>
          <div className="row" style={{ gap: 6 }}>
            {item.is_pr && <span className="pill">PR</span>}
            <Visibility v={item.visibility} />
          </div>
        </div>
        <p className="num">{liftLine(item, unit)}</p>
        <p className="muted small">
          {formatDate(`${item.taken_on}T12:00:00`, { day: "numeric", month: "short", year: "numeric" })}
          {item.technique_rating ? ` · Technique: ${RATINGS[item.technique_rating - 1]}` : ""}
        </p>
        {!editing && item.notes && <p className="small pre">{item.notes}</p>}
      </div>
      {editing && (
        <div className="stack">
          <label className="field">
            <span className="label">My technique</span>
            <select className="select" value={rating} onChange={(e) => setRating(e.target.value)}>
              <option value="">Not rated</option>
              {RATINGS.map((r, i) => <option key={r} value={i + 1}>{i + 1}: {r}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Notes</span>
            <textarea className="text-input text-area" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="row wrap" style={{ gap: 6 }}>
        {editing ? (
          <>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={saveNotes}>Save</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>
          </>
        ) : (
          <>
            <button className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>Notes</button>
            {item.visibility === "private" && item.mime !== "video/webm" && <button className="btn btn-secondary btn-sm" onClick={() => setSharing(true)}>Share…</button>}
            <button className="btn btn-danger-quiet btn-sm" disabled={busy} onClick={() => setDeleting(true)}>Delete</button>
          </>
        )}
      </div>
      <ShareDialog item={sharing ? item : null} onClose={() => setSharing(false)} onShared={() => (setSharing(false), onChanged())} />
      <ConfirmDialog
        open={deleting}
        title="Delete this video?"
        message={`It will be permanently deleted from your account.${item.visibility !== "private" ? " Its community post and public copy will be removed too." : ""} Your logged workout stays.`}
        confirmLabel="Delete"
        onCancel={() => setDeleting(false)}
        onConfirm={() => (setDeleting(false), void run(() => media("delete", { mediaId: item.id })))}
      />
    </li>
  );
}
