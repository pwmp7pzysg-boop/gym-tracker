import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase connection. Only the public (publishable / anon) key belongs here: it is
 * shipped to the browser. Never put the service_role or secret key in a NEXT_PUBLIC_ variable.
 * Workouts live in localStorage; they are copied to Supabase only when a signed-in user asks for it.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const supabaseUrl = url;
export const isSupabaseConfigured = Boolean(url && key);

let client: SupabaseClient | null = null;

/** The shared client, or null until both env variables are set. */
export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  client ??= createClient(url, key, { auth: { flowType: "pkce" } });
  return client;
}

export type ConnectionResult = { ok: true } | { ok: false; reason: string };

/** Ask the project's auth health endpoint whether the URL and key are accepted. */
export async function checkSupabaseConnection(): Promise<ConnectionResult> {
  if (!isSupabaseConfigured) return { ok: false, reason: "Add the project URL and public key to .env.local." };
  try {
    const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key } });
    if (res.ok) return { ok: true };
    if (res.status === 401 || res.status === 403) return { ok: false, reason: "The project rejected the key. Check it's the public (anon / publishable) key." };
    return { ok: false, reason: `The project answered with status ${res.status}.` };
  } catch {
    return { ok: false, reason: "Couldn't reach the project. Check the URL and your connection." };
  }
}
