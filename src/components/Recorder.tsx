"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

interface Props {
  open: boolean;
  maxSeconds: number;
  onClose: () => void;
  onDone: (file: Blob) => void;
}

export function Recorder(props: Props) {
  return (
    <Modal open={props.open} onClose={props.onClose} title="Record a set">
      <RecorderBody {...props} />
    </Modal>
  );
}

/** MP4 first: it plays everywhere and can be shared. WebM is the fallback. */
const FORMATS = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];

function RecorderBody({ maxSeconds, onClose, onDone }: Props) {
  const view = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const [state, setState] = useState<"starting" | "ready" | "recording" | "error">("starting");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("unsupported");
      return navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: true });
    };
    start().then(
      (s) => {
        if (!live) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (view.current) view.current.srcObject = s;
        setState("ready");
      },
      (e: Error) => {
        if (!live) return;
        setError(
          e.name === "NotAllowedError"
            ? "Camera access is blocked. Allow the camera and microphone for this site, or upload a video instead."
            : "No camera is available here. You can upload a video instead.",
        );
        setState("error");
      },
    );
    return () => {
      live = false;
      if (rec.current) rec.current.onstop = null;
      if (rec.current?.state === "recording") rec.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (state !== "recording") return;
    const began = Date.now();
    const timer = setInterval(() => {
      const s = (Date.now() - began) / 1000;
      setSeconds(Math.floor(s));
      if (s >= maxSeconds - 0.5 && rec.current?.state === "recording") rec.current.stop();
    }, 200);
    return () => clearInterval(timer);
  }, [state, maxSeconds]);

  const record = () => {
    if (!stream.current) return;
    const chunks: Blob[] = [];
    const mimeType = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    // About 19 MB a minute: clear enough to check form, small enough to upload from a gym.
    const r = new MediaRecorder(stream.current, { mimeType, videoBitsPerSecond: 2_400_000, audioBitsPerSecond: 96_000 });
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => onDone(new Blob(chunks, { type: r.mimeType.split(";")[0] }));
    rec.current = r;
    r.start();
    setSeconds(0);
    setState("recording");
  };

  return (
    <div className="modal-body" style={{ paddingTop: 12 }}>
      {state === "error" ? (
        <div className="notice" role="alert"><div>{error}</div></div>
      ) : (
        <video ref={view} className="media-box" autoPlay muted playsInline aria-label="Camera preview" />
      )}
      <p className="muted small num" role="status">
        {state === "recording" ? `Recording: ${seconds} of ${maxSeconds} seconds` : state === "ready" ? `Up to ${maxSeconds} seconds. Nothing is uploaded until you press Upload.` : state === "starting" ? "Starting the camera…" : ""}
      </p>
      <div className="modal-actions">
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        {state === "recording" ? (
          <button className="btn btn-danger" onClick={() => rec.current?.stop()}>Stop</button>
        ) : (
          <button className="btn btn-primary" disabled={state !== "ready"} onClick={record}>Record</button>
        )}
      </div>
    </div>
  );
}
