"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { RequireAccount } from "@/components/Account";
import { Compare } from "@/components/Compare";
import { Photos } from "@/components/Photos";
import { Ready } from "@/components/Ready";
import { Tabs } from "@/components/Tabs";
import { VideoCard } from "@/components/VideoCard";
import { VideoUpload } from "@/components/VideoUpload";
import { formatBytes, getLimits, listMedia, rows, useCloud } from "@/lib/cloud";
import { useStore } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";

const TABS = [["diary", "Diary"], ["compare", "Compare"], ["photos", "Photos"]] as const;

export default function VideosPage() {
  return (
    <Suspense>
      <Ready>
        <div className="page wide">
          <div className="page-head">
            <h1>Videos</h1>
            <p className="muted">Film your sets, look back, and see your technique change.</p>
          </div>
          <RequireAccount reason="Videos and progress photos are stored privately in your account. Logging workouts still works without one.">
            <Videos />
          </RequireAccount>
        </div>
      </Ready>
    </Suspense>
  );
}

function Videos() {
  const session = useSearchParams().get("session");
  const { data } = useStore();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("diary");
  const [filter, setFilter] = useState("");
  const [uploads, setUploads] = useState(0);
  const limits = useCloud("limits", getLimits);
  const videos = useCloud("videos", () => listMedia(["video"]));
  const used = useCloud(`used-${uploads}-${videos.data?.length ?? 0}-${tab}`, async () =>
    (await rows<{ bytes: number }[]>(getSupabase()!.from("media_items").select("bytes"))).reduce((n, r) => n + r.bytes, 0),
  );

  const all = videos.data ?? [];
  const names = [...new Set(all.map((v) => v.exercise_name).filter((n): n is string => !!n))].sort();
  const shown = filter ? all.filter((v) => v.exercise_name === filter) : all;
  const failed = limits.error ?? videos.error;

  return (
    <>
      <Tabs tabs={TABS} value={tab} onChange={setTab} label="Videos sections" />
      {failed && (
        <div className="notice" role="alert">
          <div>{failed}</div>
          <button className="btn btn-sm" onClick={() => (limits.reload(), videos.reload())}>Retry</button>
        </div>
      )}
      {limits.data && tab === "diary" && (
        <>
          <VideoUpload key={uploads} limits={limits.data} initialSession={uploads === 0 ? session : null} onUploaded={() => (setUploads((n) => n + 1), videos.reload())} />
          <section className="section" aria-labelledby="my-videos">
            <div className="section-head">
              <h2 id="my-videos">My videos</h2>
              {used.data !== null && <span className="muted small num">{formatBytes(used.data)} of {formatBytes(limits.data.user_quota_bytes)} used</span>}
            </div>
            {names.length > 1 && (
              <label className="field">
                <span className="label">Exercise</span>
                <select className="select" value={filter} onChange={(e) => setFilter(e.target.value)}>
                  <option value="">All exercises</option>
                  {names.map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
            )}
            {shown.length ? (
              <ul className="media-grid">{shown.map((v) => <VideoCard key={v.id} item={v} unit={data.settings.unit} onChanged={videos.reload} />)}</ul>
            ) : (
              videos.data && <p className="muted">No videos yet. Record or choose one above.</p>
            )}
          </section>
        </>
      )}
      {limits.data && videos.data && tab === "compare" && <Compare videos={all} unit={data.settings.unit} />}
      {limits.data && tab === "photos" && <Photos />}
    </>
  );
}
