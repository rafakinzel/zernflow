import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { createServiceClient } from "@/lib/supabase/server";
import { captureWorkspaceId } from "@/lib/sales/captacao/workspace";
import { fetchAdSpend, saveAdSpend } from "@/lib/sales/captacao/meta";
import { CAPTURE_START, CAPTURE_TIME_ZONE } from "@/lib/sales/captacao/config";
import { addDays, dayIn, isDay } from "@/lib/sales/captacao/dates";

export const maxDuration = 60;

/**
 * Every hour (cron-job.org): Meta spend per ad for the last 3 days, which
 * Meta still adjusts, from the capture's start. `?desde=YYYY-MM-DD` reads
 * further back once (at most 90 days), e.g. to fill days missed.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const token = process.env.META_ADS_READ_TOKEN;
  if (!token) return NextResponse.json({ error: "META_ADS_READ_TOKEN not set" }, { status: 503 });

  const today = dayIn(CAPTURE_TIME_ZONE);
  const asked = request.nextUrl.searchParams.get("desde");
  let since = isDay(asked) ? asked : addDays(today, -3);
  if (!isDay(asked) && since < CAPTURE_START) since = CAPTURE_START;
  if (since < addDays(today, -90)) since = addDays(today, -90);
  if (since > today) return NextResponse.json({ skipped: `nothing to read before ${since}` });

  try {
    const rows = await fetchAdSpend(token, since, today);
    const service = await createServiceClient();
    await saveAdSpend(service, await captureWorkspaceId(service), rows);
    return NextResponse.json({ since, until: today, rows: rows.length });
  } catch (err) {
    console.error("Meta spend read failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Meta read failed" }, { status: 502 });
  }
}
