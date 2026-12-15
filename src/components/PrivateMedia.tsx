"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { messageOf, signedUrl, type MediaItem } from "@/lib/cloud";

/** A fresh short-lived link for a private file, renewed if it expires while the page is open. */
function useSignedUrl(item: Pick<MediaItem, "bucket" | "path">) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const retries = useRef(0);
  const { bucket, path } = item;
  useEffect(() => {
    let live = true;
    signedUrl({ bucket, path }).then(
      (u) => live && (setUrl(u), setError(null)),
      (e) => live && setError(messageOf(e)),
    );
    return () => {
      live = false;
    };
  }, [bucket, path, tick]);
  const failed = () => {
    if (retries.current++ < 2) setTick((t) => t + 1);
    else setError("This file can't be played in this browser.");
  };
  return { url, error, failed, worked: () => (retries.current = 0) };
}

export function PrivateVideo({ item, label, videoRef }: { item: MediaItem; label: string; videoRef?: Ref<HTMLVideoElement> }) {
  const { url, error, failed, worked } = useSignedUrl(item);
  if (error) return <div className="media-box"><p className="small" role="alert">{error}</p></div>;
  if (!url) return <div className="media-box" aria-busy="true"><span className="small">Loading…</span></div>;
  return (
    <video
      ref={videoRef}
      className="media-box"
      src={`${url}#t=0.1`}
      crossOrigin="anonymous"
      controls
      playsInline
      preload="metadata"
      aria-label={label}
      onError={failed}
      onLoadedData={worked}
    />
  );
}

export function PrivateImage({ item, alt }: { item: MediaItem; alt: string }) {
  const { url, error, failed, worked } = useSignedUrl(item);
  if (error) return <div className="media-box"><p className="small" role="alert">{error}</p></div>;
  if (!url) return <div className="media-box" aria-busy="true"><span className="small">Loading…</span></div>;
  // Signed links change every time, so Next's image optimizer (and its shared cache) must not be used here.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="media-box" src={url} alt={alt} loading="lazy" onError={failed} onLoad={worked} />;
}
