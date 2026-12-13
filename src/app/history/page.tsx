"use client";

import { Ready } from "@/components/Ready";
import Link from "next/link";
import { useMemo } from "react";
import { allExercises, useStore } from "@/lib/store";
import { byNewest } from "@/lib/stats";
import { SessionLink } from "@/components/SessionLink";
import { IconHistory } from "@/components/icons";

export default function HistoryPage() {
  return (
    <Ready>
      <HistoryPageContent />
    </Ready>
  );
}

function HistoryPageContent() {
  const { data } = useStore();
  const exerciseMap = useMemo(() => new Map(allExercises(data).map((e) => [e.id, e])), [data]);

  const months = useMemo(() => {
    const groups = new Map<string, typeof data.sessions>();
    for (const s of byNewest(data.sessions)) {
      const key = new Date(s.startedAt).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups.entries()];
  }, [data]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>History</h1>
        {data.sessions.length > 0 && (
          <p className="muted">
            {data.sessions.length} {data.sessions.length === 1 ? "workout" : "workouts"} logged
          </p>
        )}
      </div>

      {months.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon">
            <IconHistory />
          </div>
          <h2>No workouts yet</h2>
          <p className="muted">Finished workouts are listed here. Open one to edit or delete it.</p>
          <Link href="/" className="btn btn-primary" style={{ marginTop: 8 }}>
            Go to Today
          </Link>
        </div>
      ) : (
        months.map(([month, sessions]) => (
          <section key={month} className="section" aria-label={month}>
            <h2 className="eyebrow" aria-hidden="true">
              {month}
            </h2>
            <ul className="list">
              {sessions.map((s) => (
                <li key={s.id}>
                  <SessionLink session={s} exerciseMap={exerciseMap} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
