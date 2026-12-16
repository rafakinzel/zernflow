import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { createServiceClient } from "@/lib/supabase/server";
import { getWorkspaceCredentials } from "@/lib/activecampaign";
import { captureWorkspaceId } from "@/lib/sales/captacao/workspace";
import {
  acDeps,
  knownContactIds,
  reconcileSignups,
  saveSignup,
} from "@/lib/sales/captacao/signups";

export const maxDuration = 60;

/**
 * Every 15 minutes (cron-job.org): records anyone on the launch list whose
 * notice never arrived. It is also the one-off import of everyone already on
 * the list: each run records as many as fit in about 45 seconds and says how
 * many are left (`left`); call it again until that is 0.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const service = await createServiceClient();
    const workspaceId = await captureWorkspaceId(service);
    const credentials = await getWorkspaceCredentials(service, workspaceId);
    if (!credentials) {
      return NextResponse.json({ error: "ActiveCampaign not connected" }, { status: 503 });
    }
    const ac = acDeps(credentials);
    const result = await reconcileSignups({
      listIds: ac.listIds,
      fetchContact: ac.fetchContact,
      knownIds: () => knownContactIds(service, workspaceId),
      save: saveSignup(service, workspaceId, "conferencia"),
      deadline: Date.now() + 45_000,
      pauseMs: 250,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("Capture check failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
