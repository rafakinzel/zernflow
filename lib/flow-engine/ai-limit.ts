import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";

// Every AI reply (sent or failed) is stored with this marker, so the limit can count them.
export const AI_REPLY_MARKER = "aiResponse";
// Caps what one contact can cost: AI replies per conversation in a rolling 24 h window.
export const AI_REPLIES_PER_DAY = 20;

export async function aiReplyLimitReached(
  supabase: SupabaseClient<Database>,
  conversationId: string,
  now: Date = new Date()
): Promise<boolean> {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await supabase
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("conversation_id", conversationId)
    .eq("sent_by_node_id", AI_REPLY_MARKER)
    .gte("created_at", since);
  // If the count cannot be read, refuse: a paid call is not worth the risk.
  if (error || count === null) return true;
  return count >= AI_REPLIES_PER_DAY;
}
