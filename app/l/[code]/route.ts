import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { isShortenable } from "@/lib/sales/links";

/**
 * Public short link: /l/<code> → the full link with its UTM labels.
 * Reads sales_short_links with the service key; that table holds only
 * code → link, never customer data. A stored link is checked again, so this
 * can only ever send someone to one of our pages.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9]{4,12}$/.test(code)) return new NextResponse("Not found", { status: 404 });

  const supabase = await createServiceClient();
  const { data } = await supabase.from("sales_short_links").select("url").eq("code", code).maybeSingle();

  if (!data || !isShortenable(data.url)) return new NextResponse("Not found", { status: 404 });
  return NextResponse.redirect(data.url, 302);
}
