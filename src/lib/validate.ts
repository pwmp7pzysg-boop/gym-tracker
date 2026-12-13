import { BUILT_IN_IDS } from "./exercises";
import { MAX_REPS, MAX_WEIGHT } from "./units";
import {
  STORAGE_VERSION,
  type AppData,
  type Draft,
  type Exercise,
  type Session,
  type SessionExercise,
  type SetEntry,
  type Unit,
} from "./types";

export type ParseResult = { ok: true; data: AppData } | { ok: false; error: string };

class InvalidData extends Error {}

function fail(msg: string): never {
  throw new InvalidData(msg);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown, where: string): string {
  if (typeof v !== "string" || v.length === 0 || v.length > 200) fail(`${where} must be a non-empty string`);
  return v;
}

function date(v: unknown, where: string): string {
  const s = str(v, where);
  if (Number.isNaN(Date.parse(s))) fail(`${where} is not a valid date`);
  return s;
}

function unit(v: unknown, where: string): Unit {
  if (v !== "kg" && v !== "lb") fail(`${where} must be "kg" or "lb"`);
  return v;
}

function arr(v: unknown, where: string): unknown[] {
  if (!Array.isArray(v)) fail(`${where} must be a list`);
  return v;
}

function set(v: unknown, where: string): SetEntry {
  if (!isObj(v)) fail(`${where} must be an object`);
  const u = unit(v.unit, `${where}.unit`);
  const weight = v.weight;
  if (weight !== null && (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0 || weight > MAX_WEIGHT[u]))
    fail(`${where}.weight is out of range`);
  const reps = v.reps;
  if (reps !== null && (typeof reps !== "number" || !Number.isInteger(reps) || reps < 1 || reps > MAX_REPS))
    fail(`${where}.reps is out of range`);
  if (typeof v.completed !== "boolean") fail(`${where}.completed must be true or false`);
  if (v.completed && (weight === null || reps === null)) fail(`${where} is completed but missing weight or reps`);
  return { id: str(v.id, `${where}.id`), weight, unit: u, reps, completed: v.completed };
}

function sessionExercises(v: unknown, where: string, knownIds: Set<string>): SessionExercise[] {
  return arr(v, where).map((x, i) => {
    const w = `${where}[${i}]`;
    if (!isObj(x)) fail(`${w} must be an object`);
    const exerciseId = str(x.exerciseId, `${w}.exerciseId`);
    if (!knownIds.has(exerciseId)) fail(`${w} refers to an unknown exercise "${exerciseId}"`);
    return {
      id: str(x.id, `${w}.id`),
      exerciseId,
      sets: arr(x.sets, `${w}.sets`).map((s, j) => set(s, `${w}.sets[${j}]`)),
    };
  });
}

function uniqueIds(items: { id: string }[], where: string) {
  const seen = new Set<string>();
  for (const it of items) {
    if (seen.has(it.id)) fail(`${where} has a duplicate id "${it.id}"`);
    seen.add(it.id);
  }
}

/** Upgrade older stored formats to the current one. Only v1 exists today. */
function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  const version = raw.version;
  if (typeof version !== "number" || !Number.isInteger(version)) fail("Missing format version");
  if (version > STORAGE_VERSION) fail(`This data was made by a newer version of the app (format ${version})`);
  if (version < 1) fail(`Unsupported format version ${version}`);
  return raw;
}

/** Strictly validate anything that claims to be app data (localStorage contents or an imported backup). */
export function parseAppData(input: unknown): ParseResult {
  try {
    if (!isObj(input)) fail("Not a Setline data file");
    const raw = migrate(input);

    if (!isObj(raw.settings)) fail("settings is missing");
    const settings = { unit: unit(raw.settings.unit, "settings.unit") };

    const customExercises: Exercise[] = arr(raw.customExercises, "customExercises").map((x, i) => {
      const w = `customExercises[${i}]`;
      if (!isObj(x)) fail(`${w} must be an object`);
      const id = str(x.id, `${w}.id`);
      if (BUILT_IN_IDS.has(id)) fail(`${w} reuses a built-in id`);
      return { id, name: str(x.name, `${w}.name`).trim(), group: typeof x.group === "string" ? x.group : "Custom", custom: true };
    });
    uniqueIds(customExercises, "customExercises");

    const known = new Set([...BUILT_IN_IDS, ...customExercises.map((e) => e.id)]);

    const sessions: Session[] = arr(raw.sessions, "sessions").map((x, i) => {
      const w = `sessions[${i}]`;
      if (!isObj(x)) fail(`${w} must be an object`);
      return {
        id: str(x.id, `${w}.id`),
        startedAt: date(x.startedAt, `${w}.startedAt`),
        finishedAt: date(x.finishedAt, `${w}.finishedAt`),
        exercises: sessionExercises(x.exercises, `${w}.exercises`, known),
      };
    });
    uniqueIds(sessions, "sessions");

    let draft: Draft | null = null;
    if (raw.draft !== null && raw.draft !== undefined) {
      if (!isObj(raw.draft)) fail("draft must be an object");
      draft = {
        id: str(raw.draft.id, "draft.id"),
        startedAt: date(raw.draft.startedAt, "draft.startedAt"),
        exercises: sessionExercises(raw.draft.exercises, "draft.exercises", known),
      };
    }

    return { ok: true, data: { version: STORAGE_VERSION, settings, customExercises, sessions, draft } };
  } catch (e) {
    if (e instanceof InvalidData) return { ok: false, error: e.message };
    throw e;
  }
}
