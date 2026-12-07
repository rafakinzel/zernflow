import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";

/**
 * Who may open the sales area (Rafa, 07/12/2026: only Rafa and Thiago).
 *
 * The database decides, not this file: `sales_viewers` lists the people and
 * `can_view_sales` also demands the authenticator code (migration 00035).
 * Every sales table reads through that function, so even a page that forgot
 * to call this would get no rows. This only shapes what the screen says.
 *
 * - "none": not on the list. The menu item is hidden and the pages 404.
 * - "needs_code": on the list, but this session did not prove the
 *   authenticator code. The page says how to fix it, and shows no data.
 * - "allowed": on the list, with the code.
 */
export type SalesAccess = "none" | "needs_code" | "allowed";

export async function getSalesAccess(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  userId: string
): Promise<SalesAccess> {
  const { data: listed, error: listError } = await supabase
    .from("sales_viewers")
    .select("user_id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();

  // Any failure (table missing, network) is treated as no access.
  if (listError || !listed) return "none";

  const { data: allowed, error: rpcError } = await supabase.rpc(
    "can_view_sales",
    { ws_id: workspaceId }
  );
  if (rpcError) return "none";

  return allowed === true ? "allowed" : "needs_code";
}
