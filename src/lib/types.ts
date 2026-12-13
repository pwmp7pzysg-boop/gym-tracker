/** Weight unit. Every logged weight keeps the unit it was entered in. */
export type Unit = "kg" | "lb";

export interface Exercise {
  id: string;
  name: string;
  /** Short grouping label such as "Chest" or "Legs". */
  group: string;
  custom: boolean;
}

export interface SetEntry {
  id: string;
  /** Weight as typed by the user, in `unit`. Zero is valid (bodyweight). Null while empty. */
  weight: number | null;
  unit: Unit;
  /** Whole reps. Null while empty. */
  reps: number | null;
  completed: boolean;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  sets: SetEntry[];
}

/** An in-progress workout. Persisted continuously so a refresh never loses it. */
export interface Draft {
  id: string;
  startedAt: string; // ISO timestamp
  exercises: SessionExercise[];
}

export interface Session {
  id: string;
  startedAt: string; // ISO timestamp
  finishedAt: string; // ISO timestamp
  exercises: SessionExercise[];
}

export interface Settings {
  unit: Unit;
}

export const STORAGE_VERSION = 1 as const;

/** The full persisted document. Bump STORAGE_VERSION and add a migration when the shape changes. */
export interface AppData {
  version: typeof STORAGE_VERSION;
  settings: Settings;
  customExercises: Exercise[];
  sessions: Session[];
  draft: Draft | null;
}

export interface BackupFile extends AppData {
  app: "setline";
  exportedAt: string;
}
