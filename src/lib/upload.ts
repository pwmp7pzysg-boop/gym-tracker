"use client";

import * as tus from "tus-js-client";
import { sha256, sniff, type Mime } from "../../supabase/functions/media/inspect";
import { CloudError, formatBytes, media, type Limits, type MediaItem, type MediaKind } from "./cloud";
import { getSupabase, supabaseUrl } from "./supabase";

export interface CheckedVideo {
  file: Blob;
  mime: Mime;
  seconds: number;
}

/** First look at a video, in the browser. The server repeats the important checks on the stored file. */
export async function checkVideo(file: Blob, limits: Limits): Promise<CheckedVideo> {
  if (file.size === 0) throw new CloudError("That file is empty.");
  if (file.size > limits.max_video_bytes)
    throw new CloudError(`That video is ${formatBytes(file.size)}. The limit is ${formatBytes(limits.max_video_bytes)}. Trim it or export it at 720p.`);
  const mime = sniff(new Uint8Array(await file.slice(0, 64).arrayBuffer()));
  if (!mime?.startsWith("video/")) throw new CloudError("That isn't an MP4, MOV or WebM video.");
  const seconds = await readDuration(file);
  if (seconds > limits.max_video_seconds + 0.5)
    throw new CloudError(`That video is ${Math.round(seconds)} seconds long. The limit is ${limits.max_video_seconds} seconds.`);
  return { file, mime, seconds };
}

function readDuration(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const done = (fn: () => void) => {
      clearTimeout(timer);
      v.onloadedmetadata = v.ontimeupdate = v.onerror = null;
      v.removeAttribute("src");
      URL.revokeObjectURL(url);
      fn();
    };
    const bad = () => done(() => reject(new CloudError("This browser can't play that video. On iPhone, set Camera → Formats to Most Compatible, or export it as MP4.")));
    const timer = setTimeout(bad, 15000);
    v.onerror = bad;
    v.onloadedmetadata = () => {
      if (v.videoWidth === 0) return bad();
      if (Number.isFinite(v.duration)) return done(() => resolve(v.duration));
      // Recordings can report "Infinity" until the browser is made to look for the end.
      v.ontimeupdate = () => Number.isFinite(v.duration) && done(() => resolve(v.duration));
      v.currentTime = 1e7;
    };
    v.src = url;
  });
}

/** Redraw a picture as a new JPEG. This limits its size and drops location and camera details. */
export async function cleanPhoto(file: Blob, maxSide = 1800): Promise<Blob> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new CloudError("This browser can't open that picture. Use a JPEG, PNG or WebP photo.");
  }
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return canvasBlob(c, "image/jpeg", 0.86);
}

export function canvasBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new CloudError("Couldn't create the picture. Try again."))), type, quality),
  );
}

export type UploadDetails = Partial<
  Pick<
    MediaItem,
    "title" | "notes" | "technique_rating" | "session_id" | "exercise_id" | "exercise_name" | "exercise_group" | "taken_on" | "sets" | "reps" | "weight" | "unit" | "is_pr" | "challenge_id"
  >
>;

interface UploadJob {
  file: Blob;
  kind: MediaKind;
  mime: Mime;
  details?: UploadDetails;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/**
 * Reserve a private path, send the file in resumable pieces, then have the server check what arrived.
 * Running it again with the same file picks up where it stopped, so a retry can't create a copy.
 */
export async function uploadMedia({ file, kind, mime, details = {}, onProgress, signal }: UploadJob): Promise<MediaItem> {
  const hash = await sha256(new Uint8Array(await file.arrayBuffer()));
  const { media: item } = await media<{ media: MediaItem }>("begin", { kind, mime, bytes: file.size, sha256: hash, details });
  if (signal?.aborted) throw new CloudError("Upload paused.", "ABORTED");
  await send(file, item, onProgress, signal);
  onProgress?.(1);
  return (await media<{ media: MediaItem }>("finalize", { mediaId: item.id })).media;
}

function send(file: Blob, item: MediaItem, onProgress?: (f: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const upload = new tus.Upload(file as File, {
      endpoint: `${supabaseUrl}/storage/v1/upload/resumable`,
      retryDelays: [0, 1500, 4000, 8000],
      chunkSize: 6 * 1024 * 1024, // required by Supabase
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      fingerprint: async () => `setline-${item.id}`,
      metadata: { bucketName: item.bucket, objectName: item.path, contentType: item.mime, cacheControl: "3600" },
      onBeforeRequest: async (req) => {
        const token = (await getSupabase()!.auth.getSession()).data.session?.access_token;
        req.setHeader("Authorization", `Bearer ${token ?? ""}`);
      },
      onProgress: (sent, total) => onProgress?.(total ? sent / total : 0),
      onSuccess: () => resolve(),
      onError: (e) => {
        const res = "originalResponse" in e ? e.originalResponse : null;
        const status = res?.getStatus();
        // The whole file is already there from an earlier try: go straight to the server check.
        if (status === 409 || /already exists/i.test(res?.getBody() ?? "")) return resolve();
        if (status === 413) return reject(new CloudError("That file is too large.", "TOO_LARGE"));
        if (status === 401 || status === 403) return reject(new CloudError("The upload wasn't allowed. Sign in again and retry.", "DENIED"));
        reject(new CloudError("The connection dropped. Try again and the upload will continue where it stopped.", "NETWORK"));
      },
    });
    signal?.addEventListener("abort", () => {
      void upload.abort();
      reject(new CloudError("Upload paused. Press Upload to continue where it stopped.", "ABORTED"));
    });
    upload.findPreviousUploads().then((prev) => {
      if (signal?.aborted) return;
      if (prev[0]) upload.resumeFromPreviousUpload(prev[0]);
      upload.start();
    }, reject);
  });
}

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
