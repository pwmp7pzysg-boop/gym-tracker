"use client";

import { useState, type ReactNode } from "react";
import { CloudError, messageOf, saveDisplayName, setNewPassword, useAccount } from "@/lib/cloud";
import { getSupabase } from "@/lib/supabase";

const MIN_PASSWORD = 8;

/** Sign in, create an account, or ask for a reset link. */
export function SignInCard({ reason }: { reason?: string }) {
  const [mode, setMode] = useState<"in" | "up" | "reset">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const submit = async () => {
    const auth = getSupabase()!.auth;
    const redirect = `${window.location.origin}/settings`;
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "in") {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw new CloudError(/confirm/i.test(error.message) ? "Confirm your email first: open the link we sent you." : "That email and password don't match an account.");
      } else if (mode === "up") {
        const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
        if (error) throw new CloudError(error.message);
        if (!data.session) setMsg({ tone: "success", text: "Check your email and open the confirmation link, then come back and sign in." });
      } else {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: redirect });
        if (error) throw new CloudError(error.message);
        setMsg({ tone: "success", text: "If that email has an account, a reset link is on its way. Open it in this browser." });
      }
    } catch (e) {
      setMsg({ tone: "error", text: messageOf(e) });
    } finally {
      setBusy(false);
    }
  };

  const swap = (m: typeof mode) => {
    setMode(m);
    setMsg(null);
  };

  return (
    <form
      className="card stack"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2>{mode === "in" ? "Sign in" : mode === "up" ? "Create an account" : "Reset your password"}</h2>
      {reason && <p className="muted">{reason}</p>}
      {msg && (
        <div className={`notice ${msg.tone === "success" ? "success" : ""}`} role={msg.tone === "error" ? "alert" : "status"}>
          <div>{msg.text}</div>
        </div>
      )}
      <label className="field">
        <span className="label">Email</span>
        <input className="text-input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {mode !== "reset" && (
        <label className="field">
          <span className="label">Password</span>
          <input
            className="text-input"
            type="password"
            autoComplete={mode === "up" ? "new-password" : "current-password"}
            required
            minLength={mode === "up" ? MIN_PASSWORD : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {mode === "up" && <span className="muted small">At least {MIN_PASSWORD} characters.</span>}
        </label>
      )}
      <button className="btn btn-primary btn-block" disabled={busy}>
        {busy ? "One moment…" : mode === "in" ? "Sign in" : mode === "up" ? "Create account" : "Send reset link"}
      </button>
      <div className="row wrap">
        {mode !== "in" && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => swap("in")}>
            I have an account
          </button>
        )}
        {mode !== "up" && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => swap("up")}>
            Create an account
          </button>
        )}
        {mode === "in" && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => swap("reset")}>
            Forgot password
          </button>
        )}
      </div>
    </form>
  );
}

/** Shows its children only to a signed-in user. Workout logging never needs this. */
export function RequireAccount({ reason, children }: { reason: string; children: ReactNode }) {
  const account = useAccount();
  if (account.status === "loading") return <p className="muted" aria-busy="true">Checking your account…</p>;
  if (account.status === "off") return <div className="notice info"><div>Accounts aren&rsquo;t set up on this copy of the app.</div></div>;
  if (account.status === "out") return <SignInCard reason={reason} />;
  return <>{children}</>;
}

export function NameForm({ current, onSaved }: { current: string | null; onSaved?: () => void }) {
  const [name, setName] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        saveDisplayName(name).then(
          () => (setError(null), setSaved(true), onSaved?.()),
          (x) => setError(messageOf(x)),
        );
      }}
    >
      <label className="field">
        <span className="label">Display name</span>
        <input className="text-input" required minLength={2} maxLength={40} value={name} onChange={(e) => (setName(e.target.value), setSaved(false))} />
        <span className="muted small">Shown next to anything you share. It doesn&rsquo;t have to be your real name.</span>
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} disabled={name.trim() === (current ?? "")}>
        {saved ? "Saved" : "Save name"}
      </button>
    </form>
  );
}

export function NewPasswordForm() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        setNewPassword(password).catch((x) => setError(messageOf(x)));
      }}
    >
      <label className="field">
        <span className="label">Choose a new password</span>
        <input className="text-input" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>Save password</button>
    </form>
  );
}
