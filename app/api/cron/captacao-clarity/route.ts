import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { createServiceClient } from "@/lib/supabase/server";
import { captureWorkspaceId } from "@/lib/sales/captacao/workspace";
import { fetchClarityDay } from "@/lib/sales/captacao/clarity";
import { CAPTURE_TIME_ZONE } from "@/lib/sales/captacao/config";
import { addDays, dayIn } from "@/lib/sales/captacao/dates";
import type { Json } from "@/lib/types/database";

/**
 * Once a day, in the morning (cron-job.org): the last 24 hours of Clarity,
 * stored under yesterday's date. A day already stored is not asked again, so
 * an extra call never spends the API's small daily allowance.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const token = process.env.CLARITY_EXPORT_TOKEN;
  if (!token) return NextResponse.json({ error: "CLARITY_EXPORT_TOKEN not set" }, { status: 503 });

  const day = addDays(dayIn(CAPTURE_TIME_ZONE), -1);
  try {
    const service = await createServiceClient();
    const workspaceId = await captureWorkspaceId(service);
    const { data: existing } = await service
      .from("sales_clarity_daily")
      .select("day")
      .eq("workspace_id", workspaceId)
      .eq("day", day)
      .maybeSingle();
    if (existing) return NextResponse.json({ skipped: `${day} already stored` });

    const metrics = (await fetchClarityDay(token)) as Json;
    const { error } = await service
      .from("sales_clarity_daily")
      .insert({ workspace_id: workspaceId, day, metrics });
    if (error) throw new Error(`sales_clarity_daily: ${error.message}`);
    return NextResponse.json({ day, stored: true });
  } catch (err) {
    console.error("Clarity snapshot failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Clarity read failed" }, { status: 502 });
  }
}
