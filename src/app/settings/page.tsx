"use client";

import Link from "next/link";
import { AccountSettings } from "@/components/AccountSettings";
import { Ready } from "@/components/Ready";
import { useRef, useState } from "react";
import { actions, useStore } from "@/lib/store";
import { parseAppData } from "@/lib/validate";
import { plural, toDateInput } from "@/lib/format";
import type { AppData, BackupFile, Unit } from "@/lib/types";
import { ConfirmDialog } from "@/components/Modal";
import { checkSupabaseConnection, isSupabaseConfigured, supabaseUrl } from "@/lib/supabase";

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export default function SettingsPage() {
  return (
    <Ready>
      <SettingsPageContent />
    </Ready>
  );
}

function SettingsPageContent() {
  const store = useStore();
  const { data } = store;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<AppData | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const [cloud, setCloud] = useState<{ state: "idle" | "checking" | "ok" | "error"; text?: string }>({ state: "idle" });

  const checkCloud = async () => {
    setCloud({ state: "checking" });
    const r = await checkSupabaseConnection();
    setCloud(r.ok ? { state: "ok", text: "Connected to Supabase." } : { state: "error", text: r.reason });
  };

  const hasData = data.sessions.length > 0 || data.customExercises.length > 0 || data.draft !== null;

  const exportBackup = () => {
    const backup: BackupFile = { app: "setline", exportedAt: new Date().toISOString(), ...data };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `setline-backup-${toDateInput(new Date().toISOString())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({ tone: "success", text: `Backup downloaded with ${plural(data.sessions.length, "workout")}.` });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setMessage({ tone: "error", text: "That file is too large to be a Setline backup." });
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setMessage({ tone: "error", text: "That file isn't valid JSON. Choose a backup exported from Setline." });
      return;
    }
    const result = parseAppData(parsed);
    if (!result.ok) {
      setMessage({ tone: "error", text: `This backup can't be used: ${result.error}. Nothing was changed.` });
      return;
    }
    if (hasData) setPending(result.data);
    else apply(result.data);
  };

  const apply = (next: AppData) => {
    actions.replaceAll(next);
    setPending(null);
    setMessage({ tone: "success", text: `Backup restored: ${plural(next.sessions.length, "workout")}.` });
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Settings</h1>
      </div>

      {message && (
        <div className={`notice ${message.tone === "success" ? "success" : ""}`} role={message.tone === "error" ? "alert" : "status"}>
          <div>{message.text}</div>
        </div>
      )}

      <AccountSettings />

      <section className="card stack" aria-labelledby="units-title">
        <div className="settings-row">
          <div>
            <h2 id="units-title" style={{ fontSize: 17 }}>
              Weight unit
            </h2>
            <p className="muted small">Converts what you see. Logged weights keep their original values.</p>
          </div>
          <div className="segmented" role="radiogroup" aria-labelledby="units-title">
            {(["kg", "lb"] as Unit[]).map((u) => (
              <button key={u} role="radio" aria-checked={data.settings.unit === u} onClick={() => actions.setUnit(u)}>
                {u}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card stack" aria-labelledby="data-title">
        <h2 id="data-title" style={{ fontSize: 17 }}>
          Your data
        </h2>
        <p className="muted">
          {store.persistent
            ? "Workouts are stored in this browser on this device, so clearing site data removes them. Export a backup file to keep a copy or move your workouts to another browser."
            : "This browser isn't allowing storage, so workouts last only until this tab closes. Export a backup to keep them."}
        </p>
        <p className="small muted num">
          {plural(data.sessions.length, "workout")} · {plural(data.customExercises.length, "custom exercise")}
          {data.draft ? " · 1 workout in progress" : ""}
        </p>
        <div className="row wrap">
          <button className="btn btn-primary" onClick={exportBackup}>
            Export backup
          </button>
          <button className="btn btn-secondary" onClick={() => fileRef.current?.click()}>
            Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            tabIndex={-1}
            aria-label="Choose a backup file"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </section>

      <section className="card stack" aria-labelledby="cloud-title">
        <div className="settings-row">
          <h2 id="cloud-title" style={{ fontSize: 17 }}>
            Cloud connection
          </h2>
          <span className={`pill ${cloud.state === "ok" ? "status-active" : "status-none"}`}>
            {cloud.state === "ok" ? "Connected" : isSupabaseConfigured ? "Set up" : "Not set up"}
          </span>
        </div>
        <p className="muted small">
          {supabaseUrl ? `Supabase project: ${supabaseUrl.replace(/^https?:\/\//, "")}. ` : ""}
          Used for accounts, videos and the community.
        </p>
        {cloud.text && (
          <p className="small" role="status" style={{ color: cloud.state === "error" ? "var(--danger)" : "var(--success)", fontWeight: 600 }}>
            {cloud.text}
          </p>
        )}
        <button className="btn btn-secondary" style={{ alignSelf: "flex-start" }} onClick={checkCloud} disabled={cloud.state === "checking"}>
          {cloud.state === "checking" ? "Checking…" : "Check connection"}
        </button>
      </section>

      <Link href="/membership" className="btn btn-secondary">
        Demo memberships
      </Link>

      <ConfirmDialog
        open={pending !== null}
        title="Replace your data?"
        message={`Your ${plural(data.sessions.length, "workout")} in this browser will be replaced by the backup's ${plural(
          pending?.sessions.length ?? 0,
          "workout",
        )}${data.draft ? ", and your workout in progress will be lost" : ""}. Export a backup first if you might want them back.`}
        confirmLabel="Replace"
        onCancel={() => setPending(null)}
        onConfirm={() => pending && apply(pending)}
      />
    </div>
  );
}
