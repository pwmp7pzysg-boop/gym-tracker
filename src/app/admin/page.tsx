"use client";

import { useState } from "react";
import { sniff, stripMp4 } from "../../../supabase/functions/media/inspect";
import { RequireAccount } from "@/components/Account";
import { ConfirmDialog } from "@/components/Modal";
import { Ready } from "@/components/Ready";
import { liftLine } from "@/components/VideoCard";
import { CloudError, getLimits, media, messageOf, POST_COLUMNS, publicUrl, rows, useAccount, useCloud, type Post } from "@/lib/cloud";
import { BUILT_IN_EXERCISES } from "@/lib/exercises";
import { formatDate, toDateInput } from "@/lib/format";
import { getSupabase } from "@/lib/supabase";
import { checkVideo, cleanPhoto } from "@/lib/upload";

export default function AdminPage() {
  return (
    <Ready>
      <div className="page wide">
        <div className="page-head">
          <h1>Admin</h1>
        </div>
        <RequireAccount reason="Admins only.">
          <Gate />
        </RequireAccount>
      </div>
    </Ready>
  );
}

/** Hiding the page is only a courtesy: the database and server refuse these actions to everyone else. */
function Gate() {
  const account = useAccount();
  if (account.status !== "in" || !account.isAdmin) return <div className="notice info"><div>This page is for admins.</div></div>;
  return (
    <>
      <Queue />
      <Reported />
      <NewChallenge />
      <NewDemo />
    </>
  );
}

function Queue() {
  const posts = useCloud("queue", () => rows<Post[]>(getSupabase()!.from("community_posts").select(POST_COLUMNS.member).eq("status", "pending").order("created_at").limit(50)));
  return (
    <section className="section" aria-labelledby="queue">
      <h2 id="queue">Waiting for review</h2>
      {posts.error && <div className="notice" role="alert"><div>{posts.error}</div></div>}
      {posts.data?.length === 0 && <p className="muted">Nothing to review.</p>}
      <ul className="media-grid">{posts.data?.map((p) => <ReviewCard key={p.id} post={p} onDone={posts.reload} />)}</ul>
    </section>
  );
}

function ReviewCard({ post, onDone }: { post: Post; onDone: () => void }) {
  const preview = useCloud(`preview-${post.id}`, async () => (await media<{ url: string }>("preview", { postId: post.id })).url);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const decide = async (decision: "approve" | "reject") => {
    setBusy(true);
    setError(null);
    try {
      await media("moderate", { postId: post.id, decision, note });
      onDone();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <li className="card media-card">
      {preview.error ? <p className="error-text">{preview.error}</p> : !preview.data ? <div className="media-box" aria-busy="true" /> : post.kind === "card" ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, short-lived link
        <img className="media-box" src={preview.data} alt={post.caption || "Achievement card"} />
      ) : (
        <video className="media-box" src={preview.data} controls playsInline preload="metadata" aria-label={`${post.exercise_name} by ${post.author_name}`} />
      )}
      <h3>{post.kind === "card" ? "Achievement card" : post.exercise_name}</h3>
      <p className="num">{liftLine(post, post.unit ?? "kg")}</p>
      {post.caption && <p className="pre">{post.caption}</p>}
      <p className="muted small">{post.author_name} · {formatDate(post.created_at)}</p>
      <label className="field">
        <span className="label">Note to the owner (optional)</span>
        <input className="text-input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="row wrap" style={{ gap: 6 }}>
        <button className="btn btn-primary btn-sm" disabled={busy || !preview.data} onClick={() => decide("approve")}>Approve and publish</button>
        <button className="btn btn-danger-quiet btn-sm" disabled={busy} onClick={() => decide("reject")}>Reject</button>
      </div>
    </li>
  );
}

interface Report {
  id: string;
  post_id: string;
  reason: string;
  details: string;
  community_posts: Pick<Post, "kind" | "author_name" | "exercise_name" | "caption" | "public_path">;
}

function Reported() {
  const reports = useCloud("reports", () =>
    rows<Report[]>(getSupabase()!.from("community_reports").select("id,post_id,reason,details,community_posts(kind,author_name,exercise_name,caption,public_path)").eq("status", "open").order("created_at").limit(50)),
  );
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const decide = (postId: string, decision: "remove" | "dismiss_reports") =>
    media("moderate", { postId, decision }).then(() => (setError(null), reports.reload()), (e) => setError(messageOf(e)));
  return (
    <section className="section" aria-labelledby="reported">
      <h2 id="reported">Reported posts</h2>
      {(error ?? reports.error) && <div className="notice" role="alert"><div>{error ?? reports.error}</div></div>}
      {reports.data?.length === 0 && <p className="muted">No open reports.</p>}
      {!!reports.data?.length && (
        <ul className="list">
          {reports.data.map((r) => (
            <li key={r.id} className="list-link" style={{ flexWrap: "wrap" }}>
              <div className="list-main">
                <div className="list-title">{r.reason}: {r.community_posts.exercise_name ?? "Achievement card"} by {r.community_posts.author_name}</div>
                {r.details && <p className="small pre">{r.details}</p>}
              </div>
              {r.community_posts.public_path && <a className="btn btn-ghost btn-sm" href={publicUrl("community-workouts", r.community_posts.public_path)} target="_blank" rel="noreferrer">View</a>}
              <button className="btn btn-secondary btn-sm" onClick={() => void decide(r.post_id, "dismiss_reports")}>Keep post</button>
              <button className="btn btn-danger-quiet btn-sm" onClick={() => setRemoving(r.post_id)}>Remove post</button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        title="Remove this post?"
        message="It leaves the wall and the public file is deleted. The owner keeps their private original."
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void decide(removing, "remove");
          setRemoving(null);
        }}
      />
    </section>
  );
}

function useSubmit(job: (form: FormData) => Promise<string>) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ tone: "success", text: await job(new FormData(form)) });
      form.reset();
    } catch (x) {
      setMessage({ tone: "error", text: messageOf(x) });
    } finally {
      setBusy(false);
    }
  };
  const note = message && <p className={message.tone === "error" ? "error-text" : "ok-text"} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>;
  return { busy, note, onSubmit };
}

/** Store a file in a curated public bucket, and take it out again if its row can't be saved. */
async function publish(bucket: string, path: string, file: Blob, mime: string, save: () => PromiseLike<{ error: unknown }>) {
  const store = getSupabase()!.storage.from(bucket);
  const up = await store.upload(path, file, { contentType: mime, cacheControl: "3600" });
  if (up.error) throw new CloudError("Couldn't upload the file. Try again.");
  if ((await save()).error) {
    await store.remove([path]);
    throw new CloudError("Couldn't save it. Check the details and try again.");
  }
}

function NewChallenge() {
  const today = toDateInput(new Date().toISOString());
  const { busy, note, onSubmit } = useSubmit(async (f) => {
    const row = { title: String(f.get("title")).trim(), description: String(f.get("description")).trim(), target: Number(f.get("target")), starts_on: f.get("starts"), ends_on: f.get("ends") };
    if (String(row.ends_on) < String(row.starts_on)) throw new CloudError("The end date is before the start date.");
    const table = getSupabase()!.from("challenges");
    const cover = f.get("cover");
    if (cover instanceof File && cover.size) {
      const path = `covers/${crypto.randomUUID()}.jpg`;
      await publish("fitness-challenges", path, await cleanPhoto(cover, 1200), "image/jpeg", () => table.insert({ ...row, cover_path: path }));
    } else if ((await table.insert(row)).error) throw new CloudError("Couldn't create the challenge. Check the details.");
    return "Challenge created.";
  });
  return (
    <form className="card stack" onSubmit={onSubmit} aria-labelledby="new-challenge">
      <h2 id="new-challenge">New challenge</h2>
      <div className="form-grid">
        <label className="field wide"><span className="label">Title</span><input className="text-input" name="title" required minLength={3} maxLength={80} /></label>
        <label className="field wide"><span className="label">Description</span><textarea className="text-input text-area" name="description" maxLength={500} /></label>
        <label className="field"><span className="label">Starts</span><input className="text-input" type="date" name="starts" required defaultValue={today} /></label>
        <label className="field"><span className="label">Ends</span><input className="text-input" type="date" name="ends" required /></label>
        <label className="field"><span className="label">Workouts needed</span><input className="text-input num" type="number" name="target" min={1} max={366} required /></label>
        <label className="field"><span className="label">Cover picture (optional, public)</span><input className="text-input file" type="file" name="cover" accept="image/*" /></label>
      </div>
      {note}
      <button className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }} disabled={busy}>{busy ? "Creating…" : "Create challenge"}</button>
    </form>
  );
}

function NewDemo() {
  const { busy, note, onSubmit } = useSubmit(async (f) => {
    const file = f.get("video") as File;
    const v = await checkVideo(file, await getLimits());
    if (v.mime !== "video/mp4") throw new CloudError("Use an MP4 video for demonstrations.");
    let clean: Uint8Array;
    try {
      clean = stripMp4(new Uint8Array(await file.arrayBuffer()));
    } catch {
      throw new CloudError("That video looks damaged.");
    }
    if (sniff(clean) !== "video/mp4") throw new CloudError("That video looks damaged.");
    const path = `${crypto.randomUUID()}.mp4`;
    await publish("exercise-demonstrations", path, new Blob([clean as Uint8Array<ArrayBuffer>], { type: "video/mp4" }), "video/mp4", () =>
      getSupabase()!.from("exercise_demos").insert({ exercise_id: f.get("exercise"), title: String(f.get("title")).trim(), path, mime: "video/mp4" }),
    );
    return "Demonstration published.";
  });
  return (
    <form className="card stack" onSubmit={onSubmit} aria-labelledby="new-demo">
      <h2 id="new-demo">New exercise demonstration</h2>
      <p className="muted small">This is public as soon as you add it. Only use videos you have the right to publish.</p>
      <div className="form-grid">
        <label className="field"><span className="label">Title</span><input className="text-input" name="title" required minLength={3} maxLength={120} /></label>
        <label className="field"><span className="label">Exercise</span><select className="select" name="exercise" required>{BUILT_IN_EXERCISES.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
        <label className="field wide"><span className="label">MP4 video</span><input className="text-input file" type="file" name="video" accept="video/mp4" required /></label>
      </div>
      {note}
      <button className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }} disabled={busy}>{busy ? "Publishing…" : "Publish"}</button>
    </form>
  );
}
