import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { refuseUnlessAgent } from "@/lib/central-agent/auth";
import { errorResponse } from "@/lib/central-agent/respond";
import { resolveWorkspaceId } from "@/lib/central-agent/store";
import { aplicarLinkMaterial } from "@/lib/central-agent/link-material";

/**
 * POST /api/v1/central/flows/:flowId/link-material
 *
 * Moves the PDF links of a flow the Central made, and that is not on yet,
 * to https://thiagoborrelli.com/material/<path>. No body. Answers
 * `{ flowId, trocas: [{ de, para }], mudou }`; a flow already on is refused.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ flowId: string }> }
) {
  const refused = refuseUnlessAgent(request);
  if (refused) return refused;

  try {
    const { flowId } = await params;
    const db = await createServiceClient();
    const workspaceId = await resolveWorkspaceId(db);
    return NextResponse.json(await aplicarLinkMaterial(db, workspaceId, flowId));
  } catch (error) {
    return errorResponse(error, "link material");
  }
}
