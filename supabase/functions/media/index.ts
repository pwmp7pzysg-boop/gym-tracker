// Runs on Deno, so it is checked there rather than by this project's TypeScript setup.
/* eslint-disable @typescript-eslint/no-explicit-any */
// Trusted side of the media platform. The service key comes from the function's own environment.
import { createClient } from "npm:@supabase/supabase-js@2";
import { inspectMp4, isReportCsv, sha256, sniff, stripMp4, stripPng } from "./inspect.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SECRET = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
const db = createClient(URL_, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });

const CONSENT_VERSION = "2026-12-15";
const PUBLIC_BUCKET = "community-workouts";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const CORS = {
  "Access-Control-Allow-Origin": "*", // safe: no cookies, every call needs a bearer token
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class Refused extends Error {
  code: string;
  status: number;
  constructor(code: string, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Throw on a database error instead of carrying on with missing data. */
function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

function id(v: unknown): string {
  if (typeof v !== "string" || !UUID.test(v)) throw new Refused("BAD_REQUEST");
  return v;
}

async function removeFile(bucket: string, path: string) {
  const { error } = await db.storage.from(bucket).remove([path]);
  if (error) throw new Error(`storage remove failed: ${error.message}`);
}

async function download(bucket: string, path: string): Promise<Uint8Array> {
  const { data, error } = await db.storage.from(bucket).download(path);
  if (error || !data) throw new Refused("FILE_NOT_UPLOADED", 409);
  return new Uint8Array(await data.arrayBuffer());
}

async function ownMedia(user: string, mediaId: unknown): Promise<Row> {
  const row = must(await db.from("media_items").select("*").eq("id", id(mediaId)).eq("user_id", user).maybeSingle()) as Row | null;
  if (!row) throw new Refused("NOT_FOUND", 404);
  return row;
}

async function requireAdmin(user: string) {
  const row = must(await db.from("user_roles").select("role").eq("user_id", user).eq("role", "admin").maybeSingle());
  if (!row) throw new Refused("ADMIN_ONLY", 403);
}

/** Take a post out of public view. The file goes first, so a failure never leaves it public but unlisted. */
async function withdraw(post: Row, status: "removed" | "rejected", extra: Row = {}) {
  if (post.public_path) await removeFile(PUBLIC_BUCKET, post.public_path);
  must(await db.from("community_posts").update({ status, public_path: null, ...extra }).eq("id", post.id));
  if (post.media_id) must(await db.from("media_items").update({ visibility: "private" }).eq("id", post.media_id));
}

// deno-lint-ignore no-explicit-any
const actions: Record<string, (user: string, body: Row) => Promise<any>> = {
  async begin(user, body) {
    // Clear this user's abandoned uploads so they don't count against the quota forever.
    const cutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const stale = must(await db.from("media_items").select("id,bucket,path").eq("user_id", user).eq("status", "pending").lt("created_at", cutoff)) as Row[];
    for (const s of stale) {
      await removeFile(s.bucket, s.path);
      must(await db.from("media_items").delete().eq("id", s.id));
    }
    const { data, error } = await db.rpc("reserve_upload", {
      p_user: user,
      p_kind: String(body.kind),
      p_mime: String(body.mime),
      p_bytes: Number(body.bytes),
      p_sha256: String(body.sha256),
      p_details: body.details ?? {},
    });
    if (error) {
      const known = ["UNSUPPORTED_TYPE", "EMPTY_FILE", "TOO_LARGE", "DUPLICATE", "QUOTA_EXCEEDED", "TOO_MANY_FILES"];
      throw new Refused(known.includes(error.message) ? error.message : "INVALID_DETAILS");
    }
    return { media: data };
  },

  async finalize(user, body) {
    const m = await ownMedia(user, body.mediaId);
    if (m.status === "ready") return { media: m };
    const bytes = await download(m.bucket, m.path);
    const lim = must(await db.from("app_limits").select("*").single()) as Row;

    let reason: string | null = null;
    let duration: number | null = null;
    if (bytes.length !== Number(m.bytes) || (await sha256(bytes)) !== m.sha256) reason = "FILE_CHANGED";
    else if (m.mime === "text/csv") {
      if (!isReportCsv(bytes)) reason = "WRONG_CONTENT";
    } else if (sniff(bytes) !== m.mime) reason = "WRONG_CONTENT";
    else if (m.mime === "video/mp4" || m.mime === "video/quicktime") {
      try {
        const info = inspectMp4(bytes);
        duration = info.duration;
        if (!info.hasVideo || !(duration > 0)) reason = "WRONG_CONTENT";
        else if (duration > lim.max_video_seconds + 1) reason = "TOO_LONG";
      } catch {
        reason = "WRONG_CONTENT";
      }
    }
    if (reason) {
      await removeFile(m.bucket, m.path);
      must(await db.from("media_items").delete().eq("id", m.id));
      throw new Refused(reason, 422);
    }
    const media = must(
      await db.from("media_items").update({ status: "ready", ready_at: new Date().toISOString(), duration_s: duration }).eq("id", m.id).select().single(),
    );
    return { media };
  },

  async delete(user, body) {
    const m = await ownMedia(user, body.mediaId);
    const posts = must(await db.from("community_posts").select("*").eq("media_id", m.id).in("status", ["pending", "approved"])) as Row[];
    for (const p of posts) await withdraw(p, "removed");
    await removeFile(m.bucket, m.path);
    must(await db.from("media_items").delete().eq("id", m.id));
    return { ok: true };
  },

  async share(user, body) {
    if (body.consent !== true || body.consentVersion !== CONSENT_VERSION) throw new Refused("CONSENT_REQUIRED");
    const m = await ownMedia(user, body.mediaId);
    if (m.status !== "ready") throw new Refused("NOT_READY");
    if (!["video", "card"].includes(m.kind)) throw new Refused("NOT_SHAREABLE");
    if (m.mime === "video/webm") throw new Refused("WEBM_NOT_SHAREABLE");
    const profile = must(await db.from("profiles").select("display_name").eq("id", user).maybeSingle()) as Row | null;
    if (!profile) throw new Refused("NAME_REQUIRED");
    const lim = must(await db.from("app_limits").select("max_shares_per_day").single()) as Row;
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count, error } = await db.from("community_posts").select("id", { count: "exact", head: true }).eq("user_id", user).gte("created_at", since);
    if (error) throw new Error(error.message);
    if ((count ?? 0) >= lim.max_shares_per_day) throw new Refused("SHARE_LIMIT", 429);

    const inserted = await db.from("community_posts").insert({
      user_id: user, media_id: m.id, kind: m.kind, author_name: profile.display_name,
      caption: String(body.caption ?? "").trim().slice(0, 280),
      exercise_id: m.exercise_id, exercise_name: m.exercise_name, exercise_group: m.exercise_group,
      sets: m.sets, reps: m.reps, weight: m.weight, unit: m.unit, is_pr: m.is_pr, challenge_id: m.challenge_id,
      consent_version: CONSENT_VERSION, mime: m.mime,
    }).select("id").single();
    if (inserted.error) {
      if (inserted.error.code === "23505") throw new Refused("ALREADY_SHARED", 409);
      throw new Error(inserted.error.message);
    }
    must(await db.from("media_items").update({ visibility: "in_review" }).eq("id", m.id));
    return { postId: inserted.data.id };
  },

  async unshare(user, body) {
    const p = must(await db.from("community_posts").select("*").eq("id", id(body.postId)).eq("user_id", user).maybeSingle()) as Row | null;
    if (!p) throw new Refused("NOT_FOUND", 404);
    if (p.status === "pending" || p.status === "approved") await withdraw(p, "removed");
    return { ok: true };
  },

  async complete_challenge(user, body) {
    const cid = id(body.challengeId);
    const c = must(await db.from("challenges").select("*").eq("id", cid).maybeSingle()) as Row | null;
    const joined = must(await db.from("challenge_participants").select("*").eq("challenge_id", cid).eq("user_id", user).maybeSingle()) as Row | null;
    if (!c || !joined) throw new Refused("NOT_FOUND", 404);
    if (joined.completed_at) return { done: true, completedAt: joined.completed_at };
    const { count, error } = await db.from("workout_sessions").select("id", { count: "exact", head: true })
      .eq("user_id", user).gte("local_date", c.starts_on).lte("local_date", c.ends_on);
    if (error) throw new Error(error.message);
    if ((count ?? 0) < c.target) return { done: false, count };
    const completedAt = new Date().toISOString();
    must(await db.from("challenge_participants").update({ completed_at: completedAt }).eq("challenge_id", cid).eq("user_id", user));
    return { done: true, completedAt };
  },

  // ---------- admin ----------

  async preview(user, body) {
    await requireAdmin(user);
    const p = must(await db.from("community_posts").select("status,media_id").eq("id", id(body.postId)).maybeSingle()) as Row | null;
    // An admin can only open a private file that its owner has submitted for review.
    if (!p || p.status !== "pending" || !p.media_id) throw new Refused("NOT_FOUND", 404);
    const m = must(await db.from("media_items").select("bucket,path").eq("id", p.media_id).single()) as Row;
    const { data, error } = await db.storage.from(m.bucket).createSignedUrl(m.path, 600);
    if (error) throw new Error(error.message);
    return { url: data.signedUrl };
  },

  async moderate(user, body) {
    await requireAdmin(user);
    const p = must(await db.from("community_posts").select("*").eq("id", id(body.postId)).maybeSingle()) as Row | null;
    if (!p) throw new Refused("NOT_FOUND", 404);
    const review = { reviewed_by: user, reviewed_at: new Date().toISOString(), review_note: String(body.note ?? "").trim().slice(0, 300) || null };

    if (body.decision === "approve") {
      if (p.status !== "pending" || !p.media_id) throw new Refused("NOT_PENDING", 409);
      const m = must(await db.from("media_items").select("*").eq("id", p.media_id).single()) as Row;
      const original = await download(m.bucket, m.path);
      let clean: Uint8Array;
      try {
        clean = m.mime === "image/png" ? stripPng(original) : stripMp4(original);
      } catch {
        throw new Refused("CANNOT_CLEAN_FILE", 422); // never publish a file we couldn't clean
      }
      const ext = ({ "image/png": "png", "video/quicktime": "mov" } as Record<string, string>)[m.mime] ?? "mp4";
      const path = `${crypto.randomUUID()}.${ext}`; // unrelated to the user or the private path
      const up = await db.storage.from(PUBLIC_BUCKET).upload(path, clean, { contentType: m.mime, cacheControl: "300", upsert: false });
      if (up.error) throw new Error(up.error.message);
      // Only publish if the owner hasn't withdrawn it while we were copying.
      const done = must(await db.from("community_posts").update({ status: "approved", public_path: path, ...review }).eq("id", p.id).eq("status", "pending").select("id")) as Row[];
      if (done.length === 0) {
        await removeFile(PUBLIC_BUCKET, path);
        throw new Refused("NOT_PENDING", 409);
      }
      must(await db.from("media_items").update({ visibility: "public" }).eq("id", m.id));
      return { ok: true };
    }
    if (body.decision === "reject" || body.decision === "remove") {
      if (!["pending", "approved"].includes(p.status)) throw new Refused("NOT_PENDING", 409);
      await withdraw(p, body.decision === "reject" ? "rejected" : "removed", review);
      must(await db.from("community_reports").update({ status: "actioned" }).eq("post_id", p.id).eq("status", "open"));
      return { ok: true };
    }
    if (body.decision === "dismiss_reports") {
      must(await db.from("community_reports").update({ status: "dismissed" }).eq("post_id", p.id).eq("status", "open"));
      return { ok: true };
    }
    throw new Refused("BAD_REQUEST");
  },
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "METHOD" });
  try {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) throw new Refused("SIGN_IN", 401);
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) throw new Refused("SIGN_IN", 401);
    const body = await req.json().catch(() => null);
    const name = typeof body?.action === "string" ? body.action : "";
    if (!Object.hasOwn(actions, name)) throw new Refused("BAD_REQUEST");
    return json(200, await actions[name](data.user.id, body));
  } catch (e) {
    if (e instanceof Refused) return json(e.status, { error: e.code });
    console.error(e);
    return json(500, { error: "SERVER" });
  }
});
