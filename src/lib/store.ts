"use client";

import { useSyncExternalStore } from "react";
import { BUILT_IN_EXERCISES } from "./exercises";
import { STORAGE_VERSION, type AppData, type Draft, type Exercise, type Session, type Unit } from "./types";
import { parseAppData } from "./validate";

export const STORAGE_KEY = "setline.data";

export interface StoreState {
  /** "loading" only during the server render and hydration pass; nothing is written until "ready". */
  status: "loading" | "ready";
  data: AppData;
  /** False when localStorage is unavailable: the app still works, but only in memory. */
  persistent: boolean;
  /** A storage problem the user should know about, or null. */
  notice: string | null;
}

const EMPTY: AppData = {
  version: STORAGE_VERSION,
  settings: { unit: "kg" },
  customExercises: [],
  sessions: [],
  draft: null,
};

const SERVER_STATE: StoreState = { status: "loading", data: EMPTY, persistent: true, notice: null };

let state: StoreState | null = null;
const listeners = new Set<() => void>();

export function newId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

function getStorage(): Storage | null {
  try {
    const s = window.localStorage;
    const probe = "setline.probe";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

function load(): StoreState {
  const storage = getStorage();
  if (!storage) {
    return {
      status: "ready",
      data: EMPTY,
      persistent: false,
      notice:
        "This browser is blocking storage (private browsing or site data turned off). You can still log, but nothing will be kept after this tab closes.",
    };
  }
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return { status: "ready", data: EMPTY, persistent: true, notice: null };

  let error: string;
  try {
    const result = parseAppData(JSON.parse(raw));
    if (result.ok) return { status: "ready", data: result.data, persistent: true, notice: null };
    error = result.error;
  } catch {
    error = "it is not valid JSON";
  }
  // Never silently destroy data we can't read: keep the original under a separate key.
  const keptKey = `${STORAGE_KEY}.unreadable.${Date.now()}`;
  try {
    storage.setItem(keptKey, raw);
  } catch {
    /* quota: the original stays in place until the next save */
  }
  return {
    status: "ready",
    data: EMPTY,
    persistent: true,
    notice: `Your saved workouts couldn't be read (${error}). The original was kept in this browser as "${keptKey}", and the app started fresh.`,
  };
}

function emit() {
  for (const l of listeners) l();
}

function current(): StoreState {
  if (state === null) state = load();
  return state;
}

function commit(next: AppData) {
  const prev = current();
  let notice = prev.notice;
  if (prev.persistent) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      notice = "Couldn't save to this browser's storage (it may be full). Export a backup from Settings to keep your data.";
    }
  }
  state = { ...prev, data: next, notice };
  emit();
}

function onStorageEvent(e: StorageEvent) {
  // Another tab changed our data: reload so tabs don't overwrite each other.
  if (e.key === STORAGE_KEY || e.key === null) {
    state = load();
    emit();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorageEvent);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorageEvent);
  };
}

export function useStore(): StoreState {
  return useSyncExternalStore(subscribe, current, () => SERVER_STATE);
}

export function allExercises(data: AppData): Exercise[] {
  return [...BUILT_IN_EXERCISES, ...data.customExercises];
}

// ---------- actions ----------

export const actions = {
  dismissNotice() {
    state = { ...current(), notice: null };
    emit();
  },

  startWorkout(): Draft {
    const data = current().data;
    if (data.draft) return data.draft;
    const draft: Draft = { id: newId("ses"), startedAt: new Date().toISOString(), exercises: [] };
    commit({ ...data, draft });
    return draft;
  },

  updateDraft(update: (d: Draft) => Draft) {
    const data = current().data;
    if (!data.draft) return;
    commit({ ...data, draft: update(data.draft) });
  },

  discardDraft() {
    const data = current().data;
    if (data.draft) commit({ ...data, draft: null });
  },

  /**
   * Save the draft as a session. Idempotent: the session reuses the draft's id and the draft is
   * cleared in the same write, so a second call (double tap, second tab) can't create a duplicate.
   */
  finishWorkout(draftId: string): { ok: true; sessionId: string } | { ok: false; error: string } {
    const data = current().data;
    if (data.sessions.some((s) => s.id === draftId)) return { ok: true, sessionId: draftId };
    const draft = data.draft;
    if (!draft || draft.id !== draftId) return { ok: false, error: "This workout is no longer active." };
    const exercises = draft.exercises
      .map((ex) => ({ ...ex, sets: ex.sets.filter((s) => s.completed) }))
      .filter((ex) => ex.sets.length > 0);
    if (exercises.length === 0) return { ok: false, error: "Complete at least one set before finishing." };
    const session: Session = {
      id: draft.id,
      startedAt: draft.startedAt,
      finishedAt: new Date().toISOString(),
      exercises,
    };
    commit({ ...data, draft: null, sessions: [...data.sessions, session] });
    return { ok: true, sessionId: session.id };
  },

  addCustomExercise(name: string): Exercise {
    const data = current().data;
    const clean = name.trim().replace(/\s+/g, " ").slice(0, 60);
    const existing = allExercises(data).find((e) => e.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    const ex: Exercise = { id: newId("ex"), name: clean, group: "Custom", custom: true };
    commit({ ...data, customExercises: [...data.customExercises, ex] });
    return ex;
  },

  updateSession(session: Session) {
    const data = current().data;
    commit({ ...data, sessions: data.sessions.map((s) => (s.id === session.id ? session : s)) });
  },

  deleteSession(id: string) {
    const data = current().data;
    commit({ ...data, sessions: data.sessions.filter((s) => s.id !== id) });
  },

  setUnit(unit: Unit) {
    const data = current().data;
    commit({ ...data, settings: { ...data.settings, unit } });
  },

  replaceAll(next: AppData) {
    commit(next);
  },
};
