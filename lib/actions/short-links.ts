"use server";

import { getWorkspace } from "@/lib/workspace";
import { getSalesAccess } from "@/lib/sales/access";
import { SHORT_LINK_BASE, isShortenable, newShortCode } from "@/lib/sales/links";

/** The "Encurtar" button: the same long link always gets the same short one. */
export async function shortenLink(url: string): Promise<{ short: string } | { error: string }> {
  if (!isShortenable(url)) return { error: "Só links das páginas do Thiago podem ser encurtados." };

  const { workspace, user, supabase } = await getWorkspace();
  if ((await getSalesAccess(supabase, workspace.id, user.id)) !== "allowed") return { error: "Sem acesso." };

  const existing = async () => {
    const { data } = await supabase
      .from("sales_short_links")
      .select("code")
      .eq("workspace_id", workspace.id)
      .eq("url", url)
      .maybeSingle();
    return data?.code;
  };

  const found = await existing();
  if (found) return { short: SHORT_LINK_BASE + found };

  for (let attempt = 0; attempt < 3; attempt++) {
    const code = newShortCode();
    const { error } = await supabase
      .from("sales_short_links")
      .insert({ code, workspace_id: workspace.id, url, created_by: user.id });
    if (!error) return { short: SHORT_LINK_BASE + code };
    if (error.code !== "23505") return { error: "Não foi possível encurtar agora." };
    // 23505: the code was taken, or someone shortened this same link a moment ago.
    const raced = await existing();
    if (raced) return { short: SHORT_LINK_BASE + raced };
  }
  return { error: "Não foi possível encurtar agora." };
}
