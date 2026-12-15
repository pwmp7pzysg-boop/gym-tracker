"use client";

import { useRef, useState } from "react";
import { CloudError, listMedia, media, messageOf, useCloud, type MediaItem } from "@/lib/cloud";
import { formatDate } from "@/lib/format";
import { canvasBlob, uploadMedia } from "@/lib/upload";
import type { Unit } from "@/lib/types";
import { ConfirmDialog } from "./Modal";
import { PrivateImage, PrivateVideo } from "./PrivateMedia";
import { liftLine } from "./VideoCard";
import { RATINGS } from "./VideoUpload";

const day = (v: MediaItem) => formatDate(`${v.taken_on}T12:00:00`, { day: "numeric", month: "short", year: "numeric" });

export function Compare({ videos, unit }: { videos: MediaItem[]; unit: Unit }) {
  const byName = new Map<string, MediaItem[]>();
  for (const v of videos) if (v.exercise_name) byName.set(v.exercise_name, [v, ...(byName.get(v.exercise_name) ?? [])]); // oldest first
  const names = [...byName].filter(([, l]) => l.length > 1).map(([n]) => n).sort();
  const [picked, setPicked] = useState("");
  const name = names.includes(picked) ? picked : names[0];

  if (!name)
    return (
      <div className="card empty">
        <h2>Two videos needed</h2>
        <p className="muted">Add at least two videos of the same exercise and you can watch them side by side here.</p>
      </div>
    );
  return (
    <>
      <label className="field">
        <span className="label">Exercise</span>
        <select className="select" value={name} onChange={(e) => setPicked(e.target.value)}>
          {names.map((n) => <option key={n}>{n}</option>)}
        </select>
      </label>
      <Pair key={name} name={name} list={byName.get(name)!} unit={unit} />
    </>
  );
}

function Pair({ name, list, unit }: { name: string; list: MediaItem[]; unit: Unit }) {
  const [leftId, setLeft] = useState(list[0].id);
  const [rightId, setRight] = useState(list[list.length - 1].id);
  const left = list.find((v) => v.id === leftId) ?? list[0];
  const right = list.find((v) => v.id === rightId) ?? list[list.length - 1];
  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [deleting, setDeleting] = useState<MediaItem | null>(null);
  const saved = useCloud("comparisons", () => listMedia(["comparison"]));

  const both = (fn: (v: HTMLVideoElement) => void) => [a.current, b.current].forEach((v) => v && fn(v));
  const play = () => both((v) => void v.play().catch(() => undefined));

  const snapshot = async () => {
    const [l, r] = [a.current, b.current];
    setBusy(true);
    setMsg(null);
    try {
      if (!l?.videoWidth || !r?.videoWidth || l.readyState < 2 || r.readyState < 2) throw new CloudError("Wait for both videos to load, then try again.");
      both((v) => v.pause());
      const H = 720;
      const w = [l, r].map((v) => Math.round((v.videoWidth / v.videoHeight) * H));
      const c = document.createElement("canvas");
      c.width = w[0] + w[1] + 12;
      c.height = H + 64;
      const g = c.getContext("2d")!;
      g.fillStyle = "#1c1c1e";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(l, 0, 0, w[0], H);
      g.drawImage(r, w[0] + 12, 0, w[1], H);
      g.fillStyle = "#fff";
      g.font = "600 28px system-ui, sans-serif";
      g.fillText(day(left), 16, H + 42);
      g.fillText(day(right), w[0] + 28, H + 42);
      await uploadMedia({
        file: await canvasBlob(c, "image/jpeg", 0.85),
        kind: "comparison",
        mime: "image/jpeg",
        details: { title: `${name}: ${day(left)} and ${day(right)}`, notes, exercise_id: right.exercise_id, exercise_name: name, exercise_group: right.exercise_group, taken_on: right.taken_on },
      });
      setNotes("");
      setMsg({ tone: "success", text: "Comparison saved privately." });
      saved.reload();
    } catch (e) {
      setMsg({ tone: "error", text: messageOf(e) });
    } finally {
      setBusy(false);
    }
  };

  const mine = saved.data?.filter((s) => s.exercise_name === name) ?? [];
  return (
    <>
      <section className="card stack" aria-label="Side by side">
        <div className="compare">
          {([["Older", left, setLeft, a], ["Newer", right, setRight, b]] as const).map(([label, v, pick, ref]) => (
            <div key={label} className="stack" style={{ gap: 8 }}>
              <label className="field">
                <span className="label">{label}</span>
                <select className="select" value={v.id} onChange={(e) => pick(e.target.value)}>
                  {list.map((x) => <option key={x.id} value={x.id}>{day(x)}</option>)}
                </select>
              </label>
              <PrivateVideo key={v.id} item={v} videoRef={ref} label={`${label} ${name} video, ${day(v)}`} />
              <p className="small num">{liftLine(v, unit)}</p>
            </div>
          ))}
        </div>
        <div className="row wrap">
          <button className="btn btn-primary btn-sm" onClick={play}>Play both</button>
          <button className="btn btn-secondary btn-sm" onClick={() => both((v) => v.pause())}>Pause both</button>
          <button className="btn btn-secondary btn-sm" onClick={() => (both((v) => (v.currentTime = 0)), play())}>Restart both</button>
          <button className="btn btn-secondary btn-sm" onClick={() => both((v) => (v.playbackRate = v.playbackRate === 1 ? 0.5 : 1))}>Half speed on/off</button>
        </div>
        <label className="field">
          <span className="label">What changed? (optional)</span>
          <textarea className="text-input text-area" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        {msg && <p className={msg.tone === "error" ? "error-text" : "ok-text"} role={msg.tone === "error" ? "alert" : "status"}>{msg.text}</p>}
        <button className="btn btn-secondary" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={snapshot}>{busy ? "Saving…" : "Save these two frames"}</button>
        <p className="muted small">You judge the technique here. The app doesn&rsquo;t analyse movement or check whether an exercise is safe.</p>
      </section>

      <section className="card stack" aria-labelledby="over-time">
        <h2 id="over-time" style={{ fontSize: 17 }}>{name} over time</h2>
        <table className="data-table">
          <thead><tr><th scope="col">Date</th><th scope="col">Lift</th><th scope="col">My technique</th></tr></thead>
          <tbody>
            {list.map((v) => (
              <tr key={v.id}><td>{day(v)}</td><td>{liftLine(v, unit) || "–"}</td><td>{v.technique_rating ? RATINGS[v.technique_rating - 1] : "Not rated"}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      {mine.length > 0 && (
        <section className="section" aria-labelledby="saved-comparisons">
          <h2 id="saved-comparisons">Saved comparisons</h2>
          <ul className="media-grid">
            {mine.map((s) => (
              <li key={s.id} className="card media-card">
                <PrivateImage item={s} alt={s.title ?? "Comparison"} />
                <p className="small" style={{ fontWeight: 600 }}>{s.title}</p>
                {s.notes && <p className="small pre">{s.notes}</p>}
                <button className="btn btn-danger-quiet btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setDeleting(s)}>Delete</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this comparison?"
        message="The saved picture and its notes will be permanently deleted. Your videos stay."
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const id = deleting?.id;
          setDeleting(null);
          media("delete", { mediaId: id }).then(saved.reload, (e) => setMsg({ tone: "error", text: messageOf(e) }));
        }}
      />
    </>
  );
}
