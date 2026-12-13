"use client";

import { Ready } from "@/components/Ready";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { actions, allExercises, useStore } from "@/lib/store";
import { byNewest, personalRecords, sessionsThisWeek, startOfWeek } from "@/lib/stats";
import { formatDate, formatTime, plural } from "@/lib/format";
import { formatWeight } from "@/lib/units";
import { SessionLink } from "@/components/SessionLink";
import { IconBolt, IconPlus } from "@/components/icons";

export default function TodayPage() {
  return (
    <Ready>
      <TodayPageContent />
    </Ready>
  );
}

function TodayPageContent() {
  const router = useRouter();
  const { data } = useStore();
  const unit = data.settings.unit;
  const exerciseMap = useMemo(() => new Map(allExercises(data).map((e) => [e.id, e])), [data]);
  const recent = useMemo(() => byNewest(data.sessions).slice(0, 3), [data.sessions]);
  const records = useMemo(() => personalRecords(data.sessions).slice(0, 5), [data.sessions]);
  const weekCount = sessionsThisWeek(data.sessions);
  const weekStart = startOfWeek(new Date()).toISOString();
  const draft = data.draft;
  const draftSets = draft?.exercises.reduce((n, e) => n + e.sets.filter((s) => s.completed).length, 0) ?? 0;

  const start = () => {
    actions.startWorkout();
    router.push("/workout");
  };

  const firstTime = data.sessions.length === 0 && !draft;

  return (
    <div className="page">
      <div className="page-head">
        <p className="eyebrow">{formatDate(new Date().toISOString(), { weekday: "long", month: "long", day: "numeric" })}</p>
        <h1>Today</h1>
      </div>

      {draft ? (
        <section className="hero" aria-labelledby="resume-title">
          <div className="stack" style={{ gap: 4 }}>
            <h2 id="resume-title">Workout in progress</h2>
            <p className="muted">
              Started {formatTime(draft.startedAt)} · {plural(draft.exercises.length, "exercise")} · {plural(draftSets, "set")} done
            </p>
          </div>
          <Link href="/workout" className="btn btn-primary btn-lg btn-block">
            Resume workout
          </Link>
        </section>
      ) : firstTime ? (
        <section className="card empty" aria-labelledby="welcome-title">
          <div className="empty-icon">
            <IconBolt />
          </div>
          <h2 id="welcome-title">Log your first workout</h2>
          <p className="muted">Start a session, add an exercise, and tap the check after each set. Everything saves as you go.</p>
          <button className="btn btn-primary btn-lg" onClick={start} style={{ marginTop: 8 }}>
            <IconPlus /> Start workout
          </button>
        </section>
      ) : (
        <button className="btn btn-primary btn-lg btn-block" onClick={start}>
          <IconPlus /> Start workout
        </button>
      )}

      {!firstTime && (
        <>
          <div className="stats">
            <div className="stat">
              <div className="stat-value num">{weekCount}</div>
              <div className="stat-label">
                {weekCount === 1 ? "workout" : "workouts"} since {formatDate(weekStart, { weekday: "short" })}
              </div>
            </div>
            <div className="stat">
              <div className="stat-value num">{data.sessions.length}</div>
              <div className="stat-label">total {data.sessions.length === 1 ? "workout" : "workouts"}</div>
            </div>
          </div>

          <section className="section" aria-labelledby="recent-title">
            <div className="section-head">
              <h2 id="recent-title">Recent</h2>
              {data.sessions.length > 3 && <Link href="/history">See all</Link>}
            </div>
            {recent.length ? (
              <ul className="list">
                {recent.map((s) => (
                  <li key={s.id}>
                    <SessionLink session={s} exerciseMap={exerciseMap} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Finished workouts will show up here.</p>
            )}
          </section>

          <section className="section" aria-labelledby="pr-title">
            <div className="section-head">
              <h2 id="pr-title">Personal records</h2>
              {records.length > 0 && <Link href="/progress">Progress</Link>}
            </div>
            {records.length ? (
              <ul className="list">
                {records.map((r) => (
                  <li key={r.exerciseId}>
                    <Link href={`/progress?exercise=${encodeURIComponent(r.exerciseId)}`} className="list-link">
                      <div className="list-main">
                        <div className="list-title">{exerciseMap.get(r.exerciseId)?.name ?? "Unknown"}</div>
                        <div className="list-sub">{formatDate(r.date, { month: "short", day: "numeric", year: "numeric" })}</div>
                      </div>
                      <div className="num" style={{ fontWeight: 650, fontSize: 17 }}>
                        {formatWeight(r.weight, r.unit, unit)} {unit} <span className="muted">× {r.reps}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Records appear once you finish a workout.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
