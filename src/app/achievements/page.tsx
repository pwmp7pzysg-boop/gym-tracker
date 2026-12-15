"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Ready } from "@/components/Ready";
import { ShareDialog } from "@/components/ShareDialog";
import { ConfirmDialog, Modal } from "@/components/Modal";
import { achievements, drawCard, type Achievement } from "@/lib/achievements";
import { CloudError, formatBytes, listMedia, media, messageOf, rows, signedUrl, useAccount, useCloud, type MediaItem } from "@/lib/cloud";
import { formatDate, plural, toDateInput } from "@/lib/format";
import { reportCsv } from "@/lib/report";
import { allExercises, useStore } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { canvasBlob, saveFile, uploadMedia } from "@/lib/upload";

const day = (d: string) => formatDate(`${d}T12:00:00`, { day: "numeric", month: "short", year: "numeric" });

export default function AchievementsPage() {
  return (
    <Ready>
      <Achievements />
    </Ready>
  );
}

function Achievements() {
  const { data } = useStore();
  const account = useAccount();
  const me = account.status === "in" ? account.user.id : null;
  const exercises = useMemo(() => new Map(allExercises(data).map((e) => [e.id, e])), [data]);
  const own = useMemo(() => achievements(data.sessions, exercises, data.settings.unit), [data, exercises]);
  const finished = useCloud(`finished-${me}`, async (): Promise<Achievement[]> => {
    if (!me) return [];
    const done = await rows<{ completed_at: string; challenges: { id: string; title: string; target: number } }[]>(
      getSupabase()!.from("challenge_participants").select("completed_at,challenges(id,title,target)").not("completed_at", "is", null),
    );
    return done.map(({ completed_at, challenges: c }) => ({
      id: `challenge-${c.id}`, title: "Challenge complete", rule: "", figure: String(c.target), detail: c.title, earnedOn: toDateInput(completed_at), progress: null,
    }));
  });
  const all = [...own, ...(finished.data ?? [])];
  const earned = all.filter((a) => a.earnedOn);
  const locked = all.filter((a) => !a.earnedOn);
  const [open, setOpen] = useState<Achievement | null>(null);

  return (
    <div className="page wide">
      <div className="page-head">
        <h1>Achievements</h1>
        <p className="muted">Earned from your workout log. Download a card, or share it if you want to.</p>
      </div>
      {earned.length > 0 && (
        <section className="section" aria-labelledby="earned">
          <h2 id="earned">Earned</h2>
          <ul className="badge-grid">
            {earned.map((a) => (
              <li key={a.id}>
                <button className="badge" onClick={() => setOpen(a)}>
                  <span className="badge-figure num">{a.figure}</span>
                  <span className="badge-title">{a.title}</span>
                  <span className="small">{a.detail ? `${a.detail} · ` : ""}{day(a.earnedOn!)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="section" aria-labelledby="next">
        <h2 id="next">Still to earn</h2>
        <ul className="list">
          {locked.map((a) => (
            <li key={a.id} className="list-link">
              <div className="list-main">
                <div className="list-title">{a.title}</div>
                <div className="list-sub">{a.rule}</div>
              </div>
              {a.progress && <span className="num muted">{a.progress.now} of {a.progress.goal}</span>}
            </li>
          ))}
          <li className="list-link">
            <div className="list-main">
              <div className="list-title">Challenge complete</div>
              <div className="list-sub">Join and finish a community challenge</div>
            </div>
            <Link href="/community" className="btn btn-secondary btn-sm">Community</Link>
          </li>
        </ul>
      </section>
      <Reports signedIn={me !== null} />
      <Modal open={open !== null} onClose={() => setOpen(null)} title={open?.title ?? ""}>
        {open && <CardBody achievement={open} name={account.status === "in" ? (account.displayName ?? "") : ""} signedIn={me !== null} onClose={() => setOpen(null)} />}
      </Modal>
    </div>
  );
}

function CardBody({ achievement, name, signedIn, onClose }: { achievement: Achievement; name: string; signedIn: boolean; onClose: () => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const [showName, setShowName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState<MediaItem | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    const c = drawCard(achievement, showName ? name : "");
    c.className = "card-preview";
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", `${achievement.title}. ${achievement.detail}`);
    holder.current?.replaceChildren(c);
  }, [achievement, showName, name]);

  const blob = () => canvasBlob(drawCard(achievement, showName ? name : ""), "image/png");
  const share = async () => {
    setBusy(true);
    setMessage(null);
    const file = await blob();
    try {
      setSharing(await uploadMedia({ file, kind: "card", mime: "image/png", details: { title: `${achievement.title}: ${achievement.detail}`.slice(0, 120), taken_on: achievement.earnedOn ?? undefined } }));
    } catch (e) {
      if (e instanceof CloudError && e.code === "DUPLICATE") {
        // Same card as before: offer the copy already in the account.
        const title = `${achievement.title}: ${achievement.detail}`.slice(0, 120);
        const before = (await listMedia(["card"]).catch(() => [])).find((m) => m.title === title && m.bytes === file.size);
        if (before?.visibility === "private") setSharing(before);
        else setMessage({ tone: "error", text: "You've already shared this card." });
      } else setMessage({ tone: "error", text: messageOf(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-body" style={{ paddingTop: 12 }}>
      <div ref={holder} />
      {name && (
        <label className="check-row">
          <input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} />
          <span>Put my display name on the card</span>
        </label>
      )}
      {message && <p className={message.tone === "error" ? "error-text" : "ok-text"} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
      {!signedIn && <p className="muted small">Sign in from Settings to share cards with the community.</p>}
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onClose}>Close</button>
        {signedIn && <button className="btn btn-secondary" disabled={busy} onClick={share}>{busy ? "Preparing…" : "Share…"}</button>}
        <button className="btn btn-primary" onClick={() => void blob().then((b) => saveFile(b, `setline-${achievement.id}.png`))}>Download</button>
      </div>
      <ShareDialog item={sharing} onClose={() => setSharing(null)} onShared={() => (setSharing(null), setMessage({ tone: "success", text: "Sent for review. It appears on the wall once it's approved." }))} />
    </div>
  );
}

function Reports({ signedIn }: { signedIn: boolean }) {
  const { data } = useStore();
  const exercises = useMemo(() => new Map(allExercises(data).map((e) => [e.id, e])), [data]);
  const saved = useCloud(`reports-${signedIn}`, () => (signedIn ? listMedia(["report"]) : Promise.resolve([])));
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<MediaItem | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const file = () => new Blob([reportCsv(data.sessions, exercises)], { type: "text/csv" });
  const name = `setline-report-${toDateInput(new Date().toISOString())}.csv`;

  return (
    <section className="card stack" aria-labelledby="reports">
      <h2 id="reports">Workout report</h2>
      <p className="muted">Every completed set as a spreadsheet file: {plural(data.sessions.length, "workout")}.</p>
      {message && <p className={message.tone === "error" ? "error-text" : "ok-text"} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
      <div className="row wrap">
        <button className="btn btn-primary btn-sm" disabled={!data.sessions.length} onClick={() => saveFile(file(), name)}>Download</button>
        {signedIn && (
          <button
            className="btn btn-secondary btn-sm"
            disabled={busy || !data.sessions.length}
            onClick={async () => {
              setBusy(true);
              setMessage(null);
              try {
                await uploadMedia({ file: file(), kind: "report", mime: "text/csv", details: { title: name, taken_on: toDateInput(new Date().toISOString()) } });
                setMessage({ tone: "success", text: "Saved privately to your account." });
                saved.reload();
              } catch (e) {
                setMessage({ tone: "error", text: messageOf(e) });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Save to my account"}
          </button>
        )}
      </div>
      {!!saved.data?.length && (
        <ul className="plain-list">
          {saved.data.map((r) => (
            <li key={r.id} className="row between wrap">
              <span>{r.title} <span className="muted small">{formatBytes(r.bytes)}</span></span>
              <span className="row" style={{ gap: 4 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => signedUrl(r, r.title ?? "report.csv").then((u) => window.location.assign(u), (e) => setMessage({ tone: "error", text: messageOf(e) }))}>Open</button>
                <button className="btn btn-danger-quiet btn-sm" onClick={() => setDeleting(r)}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this report?"
        message="The saved file will be permanently deleted. Your workouts stay."
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const id = deleting?.id;
          setDeleting(null);
          media("delete", { mediaId: id }).then(saved.reload, (e) => setMessage({ tone: "error", text: messageOf(e) }));
        }}
      />
    </section>
  );
}
