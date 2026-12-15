"use client";

import { Ready } from "@/components/Ready";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { allExercises, useStore } from "@/lib/store";
import { bestOf, byNewest, exerciseIdsWithData, topSetSeries } from "@/lib/stats";
import { formatDate, plural } from "@/lib/format";
import { formatWeight } from "@/lib/units";
import { ProgressChart } from "@/components/ProgressChart";
import { IconProgress } from "@/components/icons";

export default function ProgressPage() {
  return (
    <Suspense>
      <Ready>
        <Progress />
      </Ready>
    </Suspense>
  );
}

function Progress() {
  const router = useRouter();
  const params = useSearchParams();
  const { data } = useStore();
  const unit = data.settings.unit;
  const exerciseMap = useMemo(() => new Map(allExercises(data).map((e) => [e.id, e])), [data]);

  // Exercises with data, most recently trained first.
  const options = useMemo(() => {
    const ids = exerciseIdsWithData(data.sessions);
    const lastSeen = new Map<string, string>();
    for (const s of byNewest(data.sessions)) for (const e of s.exercises) if (!lastSeen.has(e.exerciseId)) lastSeen.set(e.exerciseId, s.startedAt);
    return ids.sort((a, b) => (lastSeen.get(b) ?? "").localeCompare(lastSeen.get(a) ?? ""));
  }, [data.sessions]);

  const requested = params.get("exercise");
  const selected = requested && options.includes(requested) ? requested : options[0];
  const series = useMemo(() => (selected ? topSetSeries(data.sessions, selected) : []), [data.sessions, selected]);
  const best = bestOf(series);
  const name = selected ? exerciseMap.get(selected)?.name ?? "Unknown" : "";

  if (options.length === 0) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>Progress</h1>
        </div>
        <div className="card empty">
          <div className="empty-icon">
            <IconProgress />
          </div>
          <h2>Nothing to chart yet</h2>
          <p className="muted">Finish a workout with completed sets and your heaviest set for each exercise is tracked here.</p>
          <Link href="/" className="btn btn-primary" style={{ marginTop: 8 }}>
            Start a workout
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Progress</h1>
      </div>

      <Link href="/achievements" className="btn btn-secondary btn-block">
        Achievements and reports
      </Link>

      <div className="stack" style={{ gap: 8 }}>
        <label className="label" htmlFor="exercise-select">
          Exercise
        </label>
        <select
          id="exercise-select"
          className="select"
          value={selected}
          onChange={(e) => router.replace(`/progress?exercise=${encodeURIComponent(e.target.value)}`, { scroll: false })}
        >
          {options.map((id) => (
            <option key={id} value={id}>
              {exerciseMap.get(id)?.name ?? "Unknown"}
            </option>
          ))}
        </select>
      </div>

      {best && (
        <div className="stats">
          <div className="stat">
            <div className="stat-value num">
              {formatWeight(best.weight, best.unit, unit)}
              <span style={{ fontSize: 18, fontWeight: 600 }}> {unit}</span>
            </div>
            <div className="stat-label">best weight</div>
          </div>
          <div className="stat">
            <div className="stat-value num">{best.reps}</div>
            <div className="stat-label">
              {best.reps === 1 ? "rep" : "reps"} at that weight · {formatDate(best.date, { month: "short", day: "numeric" })}
            </div>
          </div>
        </div>
      )}

      <section className="card stack" aria-labelledby="chart-title">
        <div>
          <h2 id="chart-title" style={{ fontSize: 17 }}>
            Heaviest set per session
          </h2>
          <p className="muted small">
            {name} · {plural(series.length, "session")}
          </p>
        </div>
        <ProgressChart series={series} unit={unit} exerciseName={name} />
        {series.length === 1 && <p className="muted small">One session so far. Log {name} again to see a trend.</p>}
        <details className="disclosure">
          <summary>Show as table</summary>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Heaviest set</th>
              </tr>
            </thead>
            <tbody>
              {[...series].reverse().map((t) => (
                <tr key={t.sessionId}>
                  <td>
                    <Link href={`/history/${t.sessionId}`}>{formatDate(t.date, { month: "short", day: "numeric", year: "numeric" })}</Link>
                  </td>
                  <td>
                    {formatWeight(t.weight, t.unit, unit)} {unit} × {t.reps}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
    </div>
  );
}
