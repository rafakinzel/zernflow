import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { refuseUnlessAgent } from "@/lib/central-agent/auth";
import { errorResponse } from "@/lib/central-agent/respond";
import { resolveWorkspaceId } from "@/lib/central-agent/store";
import { porPaginaNoAr, verPagina } from "@/lib/central-agent/paginas";

type Contexto = { params: Promise<{ slug: string }> };

/** The page's state, links and counts. */
export async function GET(request: NextRequest, { params }: Contexto) {
  const refused = refuseUnlessAgent(request);
  if (refused) return refused;
  try {
    const db = await createServiceClient();
    return NextResponse.json(await verPagina(db, await resolveWorkspaceId(db), (await params).slug));
  } catch (error) {
    return errorResponse(error, "read material page");
  }
}

/** Opens the page to the public, after Rafa and Thiago approved it. No body. */
export async function POST(request: NextRequest, { params }: Contexto) {
  const refused = refuseUnlessAgent(request);
  if (refused) return refused;
  try {
    const db = await createServiceClient();
    return NextResponse.json(await porPaginaNoAr(db, await resolveWorkspaceId(db), (await params).slug));
  } catch (error) {
    return errorResponse(error, "open material page");
  }
}
