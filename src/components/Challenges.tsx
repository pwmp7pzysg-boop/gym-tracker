"use client";

import Link from "next/link";
import { useState } from "react";
import { CloudError, media, messageOf, publicUrl, rows, syncWorkouts, useCloud, type Challenge } from "@/lib/cloud";
import { formatDate, plural, toDateInput } from "@/lib/format";
import { allExercises, useStore } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";

const day = (d: string) => formatDate(`${d}T12:00:00`, { day: "numeric", month: "short", year: "numeric" });

export function Challenges({ signedIn }: { signedIn: boolean }) {
  const { data } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const list = useCloud("challenges", () => rows<Challenge[]>(getSupabase()!.from("challenges").select("*").order("ends_on", { ascending: false }).limit(50)));
  const joined = useCloud(`mine-${signedIn}`, async () =>
    signedIn ? new Map((await rows<{ challenge_id: string; completed_at: string | null }[]>(getSupabase()!.from("challenge_participants").select("challenge_id,completed_at"))).map((j) => [j.challenge_id, j.completed_at])) : new Map<string, string | null>(),
  );
  const today = toDateInput(new Date().toISOString());

  const run = async (id: string, job: () => Promise<string | null>) => {
    setBusy(id);
    setMessage(null);
    try {
      const text = await job();
      if (text) setMessage({ tone: "success", text });
      joined.reload();
    } catch (e) {
      setMessage({ tone: "error", text: messageOf(e) });
    } finally {
      setBusy(null);
    }
  };

  if (list.error) return <div className="notice" role="alert"><div>{list.error}</div></div>;
  if (!list.data) return <p className="muted" aria-busy="true">Loading…</p>;
  if (!list.data.length) return <p className="muted">No challenges yet. An admin can create one.</p>;
  return (
    <>
      {message && <div className={`notice ${message.tone === "success" ? "success" : ""}`} role={message.tone === "error" ? "alert" : "status"}><div>{message.text}</div></div>}
      <ul className="media-grid">
        {list.data.map((c) => {
          const inWindow = data.sessions.filter((s) => {
            const d = toDateInput(s.startedAt);
            return d >= c.starts_on && d <= c.ends_on;
          });
          const isIn = joined.data?.has(c.id) ?? false;
          const done = joined.data?.get(c.id) ?? null;
          const open = today >= c.starts_on && today <= c.ends_on;
          return (
            <li key={c.id} className="card media-card">
              {/* eslint-disable-next-line @next/next/no-img-element -- resized when it was uploaded */}
              {c.cover_path && <img className="media-box cover" src={publicUrl("fitness-challenges", c.cover_path)} alt="" loading="lazy" />}
              <h3>{c.title}</h3>
              {c.description && <p className="pre">{c.description}</p>}
              <p className="muted small">{plural(c.target, "workout")} · {day(c.starts_on)} to {day(c.ends_on)}</p>
              {isIn && !done && (
                <>
                  <progress className="bar" max={c.target} value={Math.min(inWindow.length, c.target)} aria-label={`${c.title} progress`} />
                  <p className="small num">{Math.min(inWindow.length, c.target)} of {c.target} workouts</p>
                </>
              )}
              {done ? (
                <>
                  <span className="pill status-active" style={{ alignSelf: "flex-start" }}>Completed</span>
                  <Link href="/achievements" className="btn btn-secondary btn-sm">Get your card</Link>
                </>
              ) : isIn ? (
                <div className="row wrap" style={{ gap: 6 }}>
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={busy !== null || inWindow.length < c.target}
                    onClick={() =>
                      run(c.id, async () => {
                        await syncWorkouts(inWindow, new Map(allExercises(data).map((e) => [e.id, e])));
                        const r = await media<{ done: boolean }>("complete_challenge", { challengeId: c.id });
                        return r.done ? `${c.title} completed!` : "Not quite there yet.";
                      })
                    }
                  >
                    Finish challenge
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={busy !== null}
                    onClick={() =>
                      run(c.id, async () => {
                        const { error } = await getSupabase()!.from("challenge_participants").delete().eq("challenge_id", c.id);
                        if (error) throw new CloudError("Couldn't leave the challenge. Try again.");
                        return null;
                      })
                    }
                  >
                    Leave
                  </button>
                </div>
              ) : open ? (
                <button
                  className="btn btn-primary btn-sm"
                  style={{ alignSelf: "flex-start" }}
                  disabled={busy !== null || !signedIn}
                  onClick={() =>
                    run(c.id, async () => {
                      const { error } = await getSupabase()!.from("challenge_participants").insert({ challenge_id: c.id });
                      if (error) throw new CloudError("Couldn't join. Try again.");
                      return `You're in. Workouts from ${day(c.starts_on)} count.`;
                    })
                  }
                >
                  {signedIn ? "Join" : "Sign in from Settings to join"}
                </button>
              ) : (
                <p className="muted small">{today < c.starts_on ? "Not open yet" : "Ended"}</p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="muted small">Progress comes from your own log. Finishing a challenge copies those workouts to your account so they can be counted.</p>
    </>
  );
}
