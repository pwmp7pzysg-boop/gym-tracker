import Link from "next/link";
import { completedSets } from "@/lib/stats";
import { formatDate, plural } from "@/lib/format";
import type { Exercise, Session } from "@/lib/types";
import { IconChevron } from "./icons";

export function SessionLink({ session, exerciseMap }: { session: Session; exerciseMap: Map<string, Exercise> }) {
  const names = session.exercises.map((e) => exerciseMap.get(e.exerciseId)?.name ?? "Unknown");
  return (
    <Link href={`/history/${session.id}`} className="list-link">
      <div className="list-main">
        <div className="list-title">{formatDate(session.startedAt)}</div>
        <div className="list-sub">
          {plural(completedSets(session), "set")} · {names.join(", ")}
        </div>
      </div>
      <IconChevron className="chev" />
    </Link>
  );
}
