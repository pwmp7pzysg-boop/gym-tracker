"use client";

import Link from "next/link";
import { useState } from "react";
import { CloudError, messageOf, syncWorkouts, useAccount } from "@/lib/cloud";
import { plural } from "@/lib/format";
import { allExercises, useStore } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { NameForm, NewPasswordForm, SignInCard } from "./Account";
import { ConfirmDialog } from "./Modal";

export function AccountSettings() {
  const account = useAccount();
  const { data } = useStore();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  if (account.status === "off" || account.status === "loading") return null;
  if (account.status === "out") return <SignInCard reason="Optional. An account stores videos and photos privately and lets you join the community. Workout logging works without one." />;

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ tone: "success", text: await job() });
    } catch (e) {
      setMessage({ tone: "error", text: messageOf(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack" aria-labelledby="account-title">
      <div className="settings-row">
        <div>
          <h2 id="account-title" style={{ fontSize: 17 }}>Account</h2>
          <p className="muted small">{account.user.email}</p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={() => void getSupabase()!.auth.signOut({ scope: "local" })}>Sign out</button>
      </div>
      {account.recovering && <NewPasswordForm />}
      <NameForm key={account.displayName ?? ""} current={account.displayName} />
      <div className="stack" style={{ gap: 8 }}>
        <h3>Copy workouts to my account</h3>
        <p className="muted small">Keeps a private copy of your finished workouts online. It doesn&rsquo;t bring them to another device: use a backup file for that.</p>
        {message && <p className={message.tone === "error" ? "error-text" : "ok-text"} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
        <div className="row wrap">
          <button
            className="btn btn-secondary btn-sm"
            disabled={busy || !data.sessions.length}
            onClick={() => run(async () => `${plural(await syncWorkouts(data.sessions, new Map(allExercises(data).map((e) => [e.id, e]))), "workout")} copied.`)}
          >
            {busy ? "Working…" : "Copy now"}
          </button>
          <button className="btn btn-danger-quiet btn-sm" disabled={busy} onClick={() => setConfirm(true)}>Delete online copy</button>
        </div>
      </div>
      {account.isAdmin && <Link href="/admin" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }}>Open admin</Link>}
      <ConfirmDialog
        open={confirm}
        title="Delete the online copy?"
        message="Your workouts are removed from your account. The ones in this browser stay, and so do your videos."
        confirmLabel="Delete online copy"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          void run(async () => {
            const { error } = await getSupabase()!.from("workout_sessions").delete().eq("user_id", account.user.id);
            if (error) throw new CloudError("Couldn't delete the online copy. Try again.");
            return "Online copy deleted.";
          });
        }}
      />
    </section>
  );
}
