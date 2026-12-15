"use client";

import Link from "next/link";
import { useState } from "react";
import { RequireAccount } from "@/components/Account";
import { Challenges } from "@/components/Challenges";
import { ConfirmDialog, Modal } from "@/components/Modal";
import { Ready } from "@/components/Ready";
import { Tabs } from "@/components/Tabs";
import { liftLine } from "@/components/VideoCard";
import { CloudError, media, messageOf, POST_COLUMNS, publicUrl, rows, useAccount, useCloud, type Post } from "@/lib/cloud";
import { formatDate } from "@/lib/format";
import { BUILT_IN_EXERCISES } from "@/lib/exercises";
import { useStore } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import type { Unit } from "@/lib/types";

const TABS = [["wall", "Wall"], ["challenges", "Challenges"], ["learn", "Learn"], ["mine", "Mine"]] as const;
const PAGE = 12;

export default function CommunityPage() {
  return (
    <Ready>
      <Community />
    </Ready>
  );
}

function Community() {
  const account = useAccount();
  const unit = useStore().data.settings.unit;
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("wall");
  return (
    <div className="page wide">
      <div className="page-head">
        <h1>Community</h1>
        <p className="muted">Records, milestones and challenges people chose to share.</p>
      </div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} label="Community sections" />
      {account.status === "off" ? (
        <div className="notice info"><div>The community isn&rsquo;t set up on this copy of the app.</div></div>
      ) : account.status === "loading" ? (
        <p className="muted" aria-busy="true">Loading…</p>
      ) : tab === "wall" ? (
        <Wall unit={unit} me={account.status === "in" ? account.user.id : null} />
      ) : tab === "challenges" ? (
        <Challenges signedIn={account.status === "in"} />
      ) : tab === "learn" ? (
        <Demos />
      ) : (
        <RequireAccount reason="Sign in to see and manage what you've shared.">
          <Mine unit={unit} me={account.status === "in" ? account.user.id : ""} />
        </RequireAccount>
      )}
    </div>
  );
}

function PostMedia({ post }: { post: Post }) {
  if (!post.public_path) return null;
  const url = publicUrl("community-workouts", post.public_path);
  if (post.kind === "card")
    // eslint-disable-next-line @next/next/no-img-element -- already a small, fixed-size PNG
    return <img className="media-box" src={url} alt={`${post.author_name}'s achievement card${post.caption ? `: ${post.caption}` : ""}`} loading="lazy" />;
  return <video className="media-box" src={`${url}#t=0.1`} controls playsInline preload="metadata" aria-label={`${post.exercise_name ?? "Workout"} by ${post.author_name}`} />;
}

function PostText({ post, unit }: { post: Post; unit: Unit }) {
  const lift = liftLine(post, unit);
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="row between">
        <h3>{post.kind === "card" ? "Achievement" : (post.exercise_name ?? "Workout")}</h3>
        {post.is_pr && <span className="pill">PR</span>}
      </div>
      {lift && <p className="num">{lift}</p>}
      {post.caption && <p className="pre">{post.caption}</p>}
      <p className="muted small">{post.author_name} · {formatDate(post.created_at, { day: "numeric", month: "short", year: "numeric" })}</p>
    </div>
  );
}

function Wall({ unit, me }: { unit: Unit; me: string | null }) {
  const [group, setGroup] = useState("");
  const [kind, setKind] = useState<"" | "pr" | "card">("");
  const [limit, setLimit] = useState(PAGE);
  const [reporting, setReporting] = useState<Post | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const posts = useCloud(`wall-${me}-${group}-${kind}-${limit}`, () => {
    let q = getSupabase()!
      .from("community_posts")
      .select(me ? POST_COLUMNS.member : POST_COLUMNS.anon)
      .eq("status", "approved")
      .order("created_at", { ascending: false })
      .limit(limit + 1);
    if (group) q = q.eq("exercise_group", group);
    if (kind === "pr") q = q.eq("is_pr", true);
    if (kind === "card") q = q.eq("kind", "card");
    return rows<Post[]>(q);
  });
  const cheers = useCloud(`cheers-${me}`, async () => (me ? new Set((await rows<{ post_id: string }[]>(getSupabase()!.from("community_cheers").select("post_id"))).map((c) => c.post_id)) : new Set<string>()));

  const cheer = async (p: Post) => {
    if (!me) return setMessage({ tone: "error", text: "Sign in from Settings to cheer." });
    const t = getSupabase()!.from("community_cheers");
    const { error } = cheers.data?.has(p.id) ? await t.delete().eq("post_id", p.id).eq("user_id", me) : await t.insert({ post_id: p.id });
    if (error) setMessage({ tone: "error", text: "That didn't go through. Try again." });
    cheers.reload();
    posts.reload();
  };

  const groups = [...new Set(BUILT_IN_EXERCISES.map((e) => e.group)), "Custom"];
  const list = posts.data?.slice(0, limit) ?? [];
  return (
    <>
      <div className="form-grid">
        <label className="field">
          <span className="label">Exercise type</span>
          <select className="select" value={group} onChange={(e) => (setGroup(e.target.value), setLimit(PAGE))}>
            <option value="">All</option>
            {groups.map((g) => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Show</span>
          <select className="select" value={kind} onChange={(e) => (setKind(e.target.value as typeof kind), setLimit(PAGE))}>
            <option value="">Everything</option>
            <option value="pr">Personal records</option>
            <option value="card">Achievement cards</option>
          </select>
        </label>
      </div>
      {message && <div className={`notice ${message.tone === "success" ? "success" : ""}`} role={message.tone === "error" ? "alert" : "status"}><div>{message.text}</div></div>}
      {posts.error && <div className="notice" role="alert"><div>{posts.error}</div><button className="btn btn-sm" onClick={posts.reload}>Retry</button></div>}
      {list.length > 0 && (
        <ul className="media-grid">
          {list.map((p) => {
            const on = cheers.data?.has(p.id) ?? false;
            return (
              <li key={p.id} className="card media-card">
                <PostMedia post={p} />
                <PostText post={p} unit={unit} />
                <div className="row wrap" style={{ gap: 6 }}>
                  <button className={`btn btn-sm ${on ? "btn-primary" : "btn-secondary"}`} aria-pressed={on} onClick={() => void cheer(p)}>
                    Cheer <span className="num">{p.cheers_count}</span>
                  </button>
                  {p.user_id !== me && (
                    <button className="btn btn-ghost btn-sm" onClick={() => (me ? setReporting(p) : setMessage({ tone: "error", text: "Sign in from Settings to report a post." }))}>
                      Report
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {posts.data && list.length === 0 && (
        <div className="card empty">
          <h2>{group || kind ? "Nothing matches" : "The wall is empty"}</h2>
          <p className="muted">{group || kind ? "Try another filter." : "Share a video or an achievement card and it appears here once it's approved."}</p>
          {!group && !kind && <Link href="/videos" className="btn btn-primary" style={{ marginTop: 8 }}>Go to my videos</Link>}
        </div>
      )}
      {(posts.data?.length ?? 0) > limit && <button className="btn btn-secondary btn-block" onClick={() => setLimit((n) => n + PAGE)}>Show more</button>}
      <Modal open={reporting !== null} onClose={() => setReporting(null)} title="Report this post">
        {reporting && (
          <ReportForm
            post={reporting}
            onClose={() => setReporting(null)}
            onSent={() => (setReporting(null), setMessage({ tone: "success", text: "Thanks. An admin will look at it." }))}
          />
        )}
      </Modal>
    </>
  );
}

const REASONS = [["inappropriate", "Inappropriate content"], ["privacy", "Shows someone without their consent"], ["unsafe", "Encourages something dangerous"], ["spam", "Spam or misleading"], ["other", "Something else"]] as const;

function ReportForm({ post, onClose, onSent }: { post: Post; onClose: () => void; onSent: () => void }) {
  const [reason, setReason] = useState<string>(REASONS[0][0]);
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    const r = await getSupabase()!.from("community_reports").insert({ post_id: post.id, reason, details: details.trim() });
    if (!r.error) return onSent();
    setError(r.error.code === "23505" ? "You've already reported this post." : "Couldn't send the report. Try again.");
  };
  return (
    <form className="modal-body" style={{ paddingTop: 12 }} onSubmit={(e) => (e.preventDefault(), void send())}>
      <label className="field">
        <span className="label">Reason</span>
        <select className="select" value={reason} onChange={(e) => setReason(e.target.value)}>
          {REASONS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="label">Details (optional)</span>
        <textarea className="text-input text-area" maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary">Send report</button>
      </div>
    </form>
  );
}

const STATUS = { pending: "Waiting for review", approved: "Public", rejected: "Not approved", removed: "Removed" } as const;

function Mine({ unit, me }: { unit: Unit; me: string }) {
  const posts = useCloud(`mine-${me}`, () => rows<Post[]>(getSupabase()!.from("community_posts").select(POST_COLUMNS.member).eq("user_id", me).order("created_at", { ascending: false }).limit(100)));
  const [removing, setRemoving] = useState<Post | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (posts.error) return <div className="notice" role="alert"><div>{posts.error}</div></div>;
  if (!posts.data) return <p className="muted" aria-busy="true">Loading…</p>;
  if (posts.data.length === 0) return <p className="muted">You haven&rsquo;t shared anything.</p>;
  return (
    <>
      {error && <div className="notice" role="alert"><div>{error}</div></div>}
      <ul className="media-grid">
        {posts.data.map((p) => (
          <li key={p.id} className="card media-card">
            <PostMedia post={p} />
            <PostText post={p} unit={unit} />
            <span className={`pill ${p.status === "approved" ? "status-active" : "status-none"}`} style={{ alignSelf: "flex-start" }}>{STATUS[p.status]}</span>
            {p.review_note && <p className="small">Admin note: {p.review_note}</p>}
            {(p.status === "approved" || p.status === "pending") && (
              <button className="btn btn-danger-quiet btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setRemoving(p)}>
                {p.status === "pending" ? "Withdraw" : "Stop sharing"}
              </button>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={removing !== null}
        title={removing?.status === "pending" ? "Withdraw this post?" : "Stop sharing this?"}
        message={
          removing?.status === "pending"
            ? "It won't be reviewed or published. Your private original stays in your account."
            : "It leaves the wall and the public file is deleted. Someone who saw it recently may still be able to play it for a few minutes, and copies already downloaded can't be recalled. Your private original stays in your account."
        }
        confirmLabel={removing?.status === "pending" ? "Withdraw" : "Stop sharing"}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const id = removing?.id;
          setRemoving(null);
          media("unshare", { postId: id }).then(() => (setError(null), posts.reload()), (e) => setError(messageOf(e)));
        }}
      />
    </>
  );
}

function Demos() {
  const demos = useCloud("demos", async () => {
    const { data, error } = await getSupabase()!.from("exercise_demos").select("id,title,path").order("title");
    if (error) throw new CloudError("Couldn't load demonstrations. Try again.");
    return data as { id: string; title: string; path: string }[];
  });
  if (demos.error) return <div className="notice" role="alert"><div>{demos.error}</div></div>;
  if (!demos.data) return <p className="muted" aria-busy="true">Loading…</p>;
  if (!demos.data.length) return <p className="muted">No demonstrations yet. An admin can add them.</p>;
  return (
    <ul className="media-grid">
      {demos.data.map((d) => (
        <li key={d.id} className="card media-card">
          <video className="media-box" src={`${publicUrl("exercise-demonstrations", d.path)}#t=0.1`} controls playsInline preload="metadata" aria-label={d.title} />
          <h3>{d.title}</h3>
        </li>
      ))}
    </ul>
  );
}
