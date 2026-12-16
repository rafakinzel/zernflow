import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";

/**
 * The workspace the capture belongs to: the one whose sales list has people
 * on it. The notice and the cron calls carry no session, so this is how they
 * know where to write. More than one such workspace is refused rather than
 * guessed.
 */
export async function captureWorkspaceId(service: SupabaseClient<Database>): Promise<string> {
  const { data, error } = await service.from("sales_viewers").select("workspace_id");
  if (error) throw new Error(`sales_viewers: ${error.message}`);
  const ids = [...new Set((data ?? []).map((r) => r.workspace_id))];
  if (ids.length !== 1) throw new Error(`Expected one sales workspace, found ${ids.length}`);
  return ids[0];
}
