"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { User } from "@supabase/supabase-js";
import { toDateInput } from "./format";
import { getSupabase, supabaseUrl } from "./supabase";
import type { Exercise, Session, Unit } from "./types";

// ---------- account ----------

export type Account =
  | { status: "loading" }
  | { status: "off" } // Supabase isn't configured
  | { status: "out" }
  | { status: "in"; user: User; displayName: string | null; isAdmin: boolean; recovering: boolean };

let account: Account = { status: "loading" };
let started = false;
const listeners = new Set<() => void>();

function setAccount(next: Account) {
  account = next;
  for (const l of listeners) l();
}

async function loadAccount(user: User, recovering: boolean) {
  const sb = getSupabase()!;
  const [profile, role] = await Promise.all([
    sb.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    sb.from("user_roles").select("role").eq("user_id", user.id).maybeSingle(),
  ]);
  const { data } = await sb.auth.getSession();
  if (data.session?.user.id !== user.id) return; // signed out while loading
  setAccount({ status: "in", user, displayName: profile.data?.display_name ?? null, isAdmin: role.data?.role === "admin", recovering });
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!started) {
    started = true;
    const sb = getSupabase();
    if (!sb) setAccount({ status: "off" });
    else
      sb.auth.onAuthStateChange((event, session) => {
        if (!session) return setAccount({ status: "out" });
        if (event === "TOKEN_REFRESHED") return;
        if (account.status === "in" && account.user.id === session.user.id && event !== "PASSWORD_RECOVERY") return;
        // Supabase calls must not run inside this callback.
        setTimeout(() => void loadAccount(session.user, event === "PASSWORD_RECOVERY"), 0);
      });
  }
  return () => {
    listeners.delete(l);
  };
}

const LOADING: Account = { status: "loading" };
export function useAccount(): Account {
  return useSyncExternalStore(subscribe, () => account, () => LOADING);
}

export async function saveDisplayName(name: string) {
  if (account.status !== "in") return;
  const clean = name.trim();
  const { error } = await getSupabase()!.from("profiles").upsert({ id: account.user.id, display_name: clean });
  if (error) throw new CloudError("That name couldn't be saved. Use 2 to 40 characters.");
  setAccount({ ...account, displayName: clean });
}

export async function setNewPassword(password: string) {
  const { error } = await getSupabase()!.auth.updateUser({ password });
  if (error) throw new CloudError(error.message);
  if (account.status === "in") setAccount({ ...account, recovering: false });
}

// ---------- server calls ----------

/** An error whose message is safe and useful to show as is. */
export class CloudError extends Error {
  code: string;
  constructor(message: string, code = "") {
    super(message);
    this.code = code;
  }
}

const MESSAGES: Record<string, string> = {
  SIGN_IN: "Your sign-in has expired. Sign in again.",
  UNSUPPORTED_TYPE: "That file type isn't supported. Use an MP4, MOV or WebM video.",
  EMPTY_FILE: "That file is empty.",
  TOO_LARGE: "That file is too large.",
  TOO_LONG: "That video is too long.",
  DUPLICATE: "You've already uploaded this exact file.",
  QUOTA_EXCEEDED: "Your storage is full. Delete something to make room.",
  TOO_MANY_FILES: "You've reached the maximum number of files. Delete some to add more.",
  INVALID_DETAILS: "Some of the details aren't valid. Check the numbers and date.",
  FILE_CHANGED: "The upload didn't arrive intact, so it was discarded. Try again.",
  WRONG_CONTENT: "That file isn't what it claims to be, or it's damaged. It was discarded.",
  FILE_NOT_UPLOADED: "The upload didn't finish. Try again to continue it.",
  CONSENT_REQUIRED: "You need to agree before sharing.",
  NAME_REQUIRED: "Choose a display name in Settings first.",
  NOT_SHAREABLE: "This can't be shared.",
  WEBM_NOT_SHAREABLE: "WebM videos can't be shared, because private details inside them can't be removed safely. Use an MP4 or MOV video.",
  ALREADY_SHARED: "This is already shared or waiting for review.",
  SHARE_LIMIT: "You've shared a lot today. Try again tomorrow.",
  NOT_FOUND: "That item no longer exists.",
  NOT_PENDING: "This was already handled.",
  CANNOT_CLEAN_FILE: "Private details couldn't be removed from this file, so it wasn't published. Reject it and ask for another export.",
  ADMIN_ONLY: "Only an admin can do that.",
  SERVER: "Something went wrong on the server. Try again.",
};

export async function media<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const sb = getSupabase();
  const token = (await sb?.auth.getSession())?.data.session?.access_token;
  if (!token) throw new CloudError(MESSAGES.SIGN_IN, "SIGN_IN");
  let res: Response;
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...body }),
    });
  } catch {
    throw new CloudError("Couldn't reach the server. Check your connection and try again.", "NETWORK");
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) {
    const code = json?.error ?? "SERVER";
    throw new CloudError(MESSAGES[code] ?? MESSAGES.SERVER, code);
  }
  return json;
}

export function messageOf(e: unknown): string {
  return e instanceof CloudError ? e.message : "Something went wrong. Try again.";
}

/** Run a Supabase query and turn a failure into a readable error instead of an empty list. */
export async function rows<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw new CloudError("Couldn't load this. Check your connection and try again.");
  return data as T;
}

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  reload: () => void;
}

/** Load something when the component mounts or `key` changes. Keeps old data visible while reloading. */
export function useCloud<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key, data: null, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ key, data, error: null }),
      (e) => live && setState({ key, data: null, error: messageOf(e) }),
    );
    return () => {
      live = false;
    };
    // `key` stands for everything `load` depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const fresh = state.key === key;
  return { data: fresh ? state.data : null, error: fresh ? state.error : null, reload };
}

// ---------- rows ----------

export interface Limits {
  max_video_bytes: number;
  max_video_seconds: number;
  max_photo_bytes: number;
  user_quota_bytes: number;
}

export type MediaKind = "video" | "photo" | "comparison" | "report" | "card";

export interface MediaItem {
  id: string;
  kind: MediaKind;
  bucket: string;
  path: string;
  mime: string;
  bytes: number;
  duration_s: number | null;
  status: "pending" | "ready";
  visibility: "private" | "in_review" | "public";
  title: string | null;
  notes: string | null;
  technique_rating: number | null;
  session_id: string | null;
  exercise_id: string | null;
  exercise_name: string | null;
  exercise_group: string | null;
  taken_on: string;
  sets: number | null;
  reps: number | null;
  weight: number | null;
  unit: Unit | null;
  is_pr: boolean;
  challenge_id: string | null;
  created_at: string;
}

export interface Post {
  id: string;
  user_id?: string;
  media_id?: string | null;
  kind: "video" | "card";
  author_name: string;
  caption: string;
  exercise_name: string | null;
  exercise_group: string | null;
  sets: number | null;
  reps: number | null;
  weight: number | null;
  unit: Unit | null;
  is_pr: boolean;
  challenge_id: string | null;
  status: "pending" | "approved" | "rejected" | "removed";
  public_path: string | null;
  cheers_count: number;
  review_note?: string | null;
  created_at: string;
}

const POST_PUBLIC = "id,kind,author_name,caption,exercise_name,exercise_group,sets,reps,weight,unit,is_pr,challenge_id,status,public_path,cheers_count,created_at";
export const POST_COLUMNS = { anon: POST_PUBLIC, member: `${POST_PUBLIC},user_id,media_id,review_note` };

export interface Challenge {
  id: string;
  title: string;
  description: string;
  target: number;
  starts_on: string;
  ends_on: string;
  cover_path: string | null;
}

export const getLimits = () => rows<Limits>(getSupabase()!.from("app_limits").select("*").single());

export const listMedia = (kinds: MediaKind[]) =>
  rows<MediaItem[]>(
    getSupabase()!.from("media_items").select("*").in("kind", kinds).eq("status", "ready").order("taken_on", { ascending: false }).order("created_at", { ascending: false }),
  );

/** Private files open only through links that stop working after ten minutes. */
export async function signedUrl(item: Pick<MediaItem, "bucket" | "path">, download?: string): Promise<string> {
  const { data, error } = await getSupabase()!.storage.from(item.bucket).createSignedUrl(item.path, 600, download ? { download } : undefined);
  if (error) throw new CloudError("Couldn't open this file. Try again.");
  return data.signedUrl;
}

export function publicUrl(bucket: string, path: string): string {
  return getSupabase()!.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

// ---------- workout sync ----------

/** Copy finished workouts to the signed-in account. The browser copy stays the original. */
export async function syncWorkouts(sessions: Session[], exercises: Map<string, Exercise>): Promise<number> {
  const sb = getSupabase()!;
  const fail = "Couldn't copy your workouts. Your local workouts are unchanged. Try again.";
  for (let i = 0; i < sessions.length; i += 50) {
    const batch = sessions.slice(i, i + 50);
    const sets = batch.flatMap((s) =>
      s.exercises
        .flatMap((ex) => ex.sets.filter((x) => x.completed && x.weight !== null && x.reps !== null).map((x) => ({ ex, x })))
        .map(({ ex, x }, position) => ({
          session_id: s.id,
          position,
          exercise_id: ex.exerciseId,
          exercise_name: exercises.get(ex.exerciseId)?.name ?? "Unknown",
          exercise_group: (exercises.get(ex.exerciseId)?.group ?? "Other").slice(0, 60),
          weight: x.weight,
          unit: x.unit,
          reps: x.reps,
        })),
    );
    const a = await sb.from("workout_sessions").upsert(
      batch.map((s) => ({ id: s.id, local_date: toDateInput(s.startedAt), started_at: s.startedAt, finished_at: s.finishedAt, synced_at: new Date().toISOString() })),
      { onConflict: "user_id,id" },
    );
    if (a.error) throw new CloudError(fail);
    const b = await sb.from("workout_sets").delete().in("session_id", batch.map((s) => s.id));
    if (b.error) throw new CloudError(fail);
    if (sets.length) {
      const c = await sb.from("workout_sets").insert(sets);
      if (c.error) throw new CloudError(fail);
    }
  }
  return sessions.length;
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
