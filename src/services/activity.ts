import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, TablesInsert } from "@/types/database";

/**
 * Append to the activity log. Never throws: a logging failure must not fail
 * the operation being logged.
 */
export async function logActivity(
  supabase: SupabaseClient<Database>,
  entry: TablesInsert<"activity_log">,
): Promise<void> {
  const { error } = await supabase.from("activity_log").insert({
    ...entry,
    message: entry.message.slice(0, 1000),
  });
  if (error) console.error("[activity] failed to log", entry.event, error.message);
}
