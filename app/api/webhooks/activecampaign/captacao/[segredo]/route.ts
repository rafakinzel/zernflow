import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { secretsMatch } from "@/lib/cron-auth";
import { getWorkspaceCredentials } from "@/lib/activecampaign";
import { captureWorkspaceId } from "@/lib/sales/captacao/workspace";
import { acDeps, readNotice, recordFromNotice, saveSignup } from "@/lib/sales/captacao/signups";

/**
 * ActiveCampaign's notice of a subscription to the launch list (list 26).
 *
 * ActiveCampaign does not sign notices and cannot send a header, so the
 * address itself carries a secret (AC_CAPTACAO_WEBHOOK_SECRET). Even with the
 * secret, the body only says whom to look up: the signup is written from the
 * ActiveCampaign API, and only if the contact is really on the list.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ segredo: string }> }
) {
  const { segredo } = await params;
  if (!secretsMatch(segredo, process.env.AC_CAPTACAO_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const notice = await readNotice(request);
  try {
    const service = await createServiceClient();
    const workspaceId = await captureWorkspaceId(service);
    const credentials = await getWorkspaceCredentials(service, workspaceId);
    if (!credentials) {
      return NextResponse.json({ error: "ActiveCampaign not connected" }, { status: 503 });
    }
    const result = await recordFromNotice(notice, {
      ...acDeps(credentials),
      save: saveSignup(service, workspaceId, "aviso"),
    });
    return NextResponse.json({ result });
  } catch (err) {
    // The 15-minute check picks up whatever this missed.
    console.error("Capture notice failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Internal error" }, { status: 503 });
  }
}
