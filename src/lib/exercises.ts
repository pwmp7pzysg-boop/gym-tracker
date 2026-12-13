import type { Exercise } from "./types";

/** Starter exercise list. IDs are stable forever: saved sessions refer to them. */
export const BUILT_IN_EXERCISES: readonly Exercise[] = [
  { id: "bench-press", name: "Bench Press", group: "Chest", custom: false },
  { id: "incline-db-press", name: "Incline Dumbbell Press", group: "Chest", custom: false },
  { id: "push-up", name: "Push-up", group: "Chest", custom: false },
  { id: "back-squat", name: "Back Squat", group: "Legs", custom: false },
  { id: "front-squat", name: "Front Squat", group: "Legs", custom: false },
  { id: "romanian-deadlift", name: "Romanian Deadlift", group: "Legs", custom: false },
  { id: "leg-press", name: "Leg Press", group: "Legs", custom: false },
  { id: "deadlift", name: "Deadlift", group: "Back", custom: false },
  { id: "barbell-row", name: "Barbell Row", group: "Back", custom: false },
  { id: "pull-up", name: "Pull-up", group: "Back", custom: false },
  { id: "lat-pulldown", name: "Lat Pulldown", group: "Back", custom: false },
  { id: "overhead-press", name: "Overhead Press", group: "Shoulders", custom: false },
  { id: "lateral-raise", name: "Lateral Raise", group: "Shoulders", custom: false },
  { id: "barbell-curl", name: "Barbell Curl", group: "Arms", custom: false },
  { id: "triceps-pushdown", name: "Triceps Pushdown", group: "Arms", custom: false },
  { id: "plank", name: "Plank", group: "Core", custom: false },
];

export const BUILT_IN_IDS = new Set(BUILT_IN_EXERCISES.map((e) => e.id));
