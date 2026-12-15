"use client";

import { useState } from "react";
import { media, messageOf, useAccount, type MediaItem } from "@/lib/cloud";
import { NameForm } from "./Account";
import { Modal } from "./Modal";

const CONSENT_VERSION = "2026-12-15"; // must match the server; change both when the wording below changes

export function ShareDialog({ item, onClose, onShared }: { item: MediaItem | null; onClose: () => void; onShared: () => void }) {
  return (
    <Modal open={item !== null} onClose={onClose} title={item?.kind === "card" ? "Share this card?" : "Share this video?"}>
      {item && <ShareBody item={item} onClose={onClose} onShared={onShared} />}
    </Modal>
  );
}

function ShareBody({ item, onClose, onShared }: { item: MediaItem; onClose: () => void; onShared: () => void }) {
  const account = useAccount();
  const [caption, setCaption] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (account.status !== "in") return null;

  if (!account.displayName)
    return (
      <div className="modal-body" style={{ paddingTop: 12 }}>
        <p className="muted">Choose the name people will see first.</p>
        <NameForm current={null} />
      </div>
    );

  const share = async () => {
    setBusy(true);
    setError(null);
    try {
      await media("share", { mediaId: item.id, caption, consent: agreed, consentVersion: CONSENT_VERSION });
      onShared();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  const what = item.kind === "card" ? "card" : "video";

  return (
    <div className="modal-body" style={{ paddingTop: 12 }}>
      <ul className="plain-points">
        <li>An admin watches it first. Until they approve it, it stays private.</li>
        <li><strong>Once approved, anyone with its web address can view or download it</strong>, even without an account.</li>
        <li>People will see your display name, <strong>{account.displayName}</strong>, plus the exercise, weight, sets and reps. Your notes stay private.</li>
        <li>We remove location and device details from the file. We can&rsquo;t hide faces, voices or anything else in the picture.</li>
        <li>You can take it down at any time. Copies people already downloaded can&rsquo;t be recalled.</li>
      </ul>
      <label className="field">
        <span className="label">Caption (optional)</span>
        <input className="text-input" maxLength={280} value={caption} onChange={(e) => setCaption(e.target.value)} />
      </label>
      <label className="check-row">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>I want to share a public copy of this {what}, and everyone shown in it agrees.</span>
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="btn btn-secondary" onClick={onClose}>Keep private</button>
        <button className="btn btn-primary" disabled={!agreed || busy} onClick={share}>{busy ? "Sending…" : "Send for review"}</button>
      </div>
    </div>
  );
}
