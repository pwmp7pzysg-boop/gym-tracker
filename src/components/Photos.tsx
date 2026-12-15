"use client";

import { useRef, useState } from "react";
import { listMedia, media, messageOf, useCloud, type MediaItem } from "@/lib/cloud";
import { formatDate, toDateInput } from "@/lib/format";
import { cleanPhoto, uploadMedia } from "@/lib/upload";
import { ConfirmDialog } from "./Modal";
import { PrivateImage } from "./PrivateMedia";

export function Photos() {
  const photos = useCloud("photos", () => listMedia(["photo"]));
  const input = useRef<HTMLInputElement>(null);
  const [date, setDate] = useState(() => toDateInput(new Date().toISOString()));
  const [notes, setNotes] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<MediaItem | null>(null);

  const add = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setProgress(0);
    try {
      await uploadMedia({ file: await cleanPhoto(file), kind: "photo", mime: "image/jpeg", details: { taken_on: date, notes }, onProgress: setProgress });
      setNotes("");
      photos.reload();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setProgress(null);
    }
  };

  return (
    <>
      <section className="card stack" aria-labelledby="add-photo">
        <h2 id="add-photo">Add a progress photo</h2>
        <p className="muted small">Only you can see these, and they can&rsquo;t be shared from here. Location and camera details are removed before upload.</p>
        <div className="form-grid">
          <label className="field">
            <span className="label">Date</span>
            <input className="text-input" type="date" max={toDateInput(new Date().toISOString())} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Note (optional)</span>
            <input className="text-input" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>
        {(error ?? photos.error) && <p className="error-text" role="alert">{error ?? photos.error}</p>}
        {progress !== null && <progress className="bar" max={1} value={progress} aria-label="Upload progress" />}
        <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} disabled={progress !== null} onClick={() => input.current?.click()}>
          {progress !== null ? "Uploading…" : "Choose a photo"}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="visually-hidden"
          tabIndex={-1}
          aria-label="Choose a progress photo"
          onChange={(e) => {
            void add(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </section>
      {photos.data?.length ? (
        <ul className="media-grid">
          {photos.data.map((p) => {
            const when = formatDate(`${p.taken_on}T12:00:00`, { day: "numeric", month: "short", year: "numeric" });
            return (
              <li key={p.id} className="card media-card">
                <PrivateImage item={p} alt={`Progress photo from ${when}`} />
                <div className="row between">
                  <span className="label">{when}</span>
                  <button className="btn btn-danger-quiet btn-sm" onClick={() => setDeleting(p)}>Delete</button>
                </div>
                {p.notes && <p className="small pre">{p.notes}</p>}
              </li>
            );
          })}
        </ul>
      ) : (
        photos.data && <p className="muted">No progress photos yet.</p>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this photo?"
        message="It will be permanently deleted from your account."
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const id = deleting?.id;
          setDeleting(null);
          media("delete", { mediaId: id }).then(photos.reload, (e) => setError(messageOf(e)));
        }}
      />
    </>
  );
}
