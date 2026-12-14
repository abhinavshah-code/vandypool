import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Supabase client with full access, for server-only jobs like sending alerts.
 * Never import this from a "use client" file. Returns null if the secret key
 * isn't set (alerts are then skipped).
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
