import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MetaApiError } from "@/lib/meta/graph";
import { parseOnlineFollowers } from "@/lib/publishing/best-time";
import { getAccountGraph, MetaReconnectRequired } from "@/services/meta/accounts";
import type { Database } from "@/types/database";

type Db = SupabaseClient<Database>;

/**
 * Daily: when each Instagram account's followers are online (last 7 days of
 * online_followers; needs instagram_manage_insights and ≥ 100 followers).
 * Missing data is recorded as null so scheduling falls back to prime time.
 */
export async function refreshAudienceHours(supabase: Db, signal?: AbortSignal) {
  const { data: accounts } = await supabase
    .from("social_accounts")
    .select("id, account_id")
    .eq("platform", "instagram")
    .eq("connection_status", "connected");

  const results: { id: string; ok: boolean; note?: string }[] = [];
  for (const account of accounts ?? []) {
    let hours: number[] | null = null;
    let note: string | undefined;
    try {
      const { graph } = await getAccountGraph(supabase, account.id, signal);
      const until = Math.floor(Date.now() / 1000);
      const json = await graph.get(`/${account.account_id}/insights`, {
        metric: "online_followers",
        period: "lifetime",
        since: until - 7 * 86_400,
        until,
      });
      hours = parseOnlineFollowers(json);
      if (!hours) note = "No data yet (needs 100+ followers)";
    } catch (err) {
      // Missing permission or too few followers isn't an account problem — just no data.
      note = err instanceof MetaApiError || err instanceof MetaReconnectRequired ? err.message : "Insights unavailable";
    }
    await supabase
      .from("social_accounts")
      // Keep the last good data if this refresh came back empty.
      .update({ audience_updated_at: new Date().toISOString(), ...(hours ? { audience_hours: hours } : {}) })
      .eq("id", account.id);
    results.push({ id: account.id, ok: !!hours, note });
  }
  return results;
}
