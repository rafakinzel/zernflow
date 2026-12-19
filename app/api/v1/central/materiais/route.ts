import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { refuseUnlessAgent } from "@/lib/central-agent/auth";
import { errorResponse } from "@/lib/central-agent/respond";
import { resolveWorkspaceId } from "@/lib/central-agent/store";
import { InputError } from "@/lib/central-agent/flow-template";
import { salvarPagina } from "@/lib/central-agent/paginas";

/**
 * POST /api/v1/central/materiais
 *
 * Creates the sign-up page of a material as a preview, or replaces what is in
 * it. Multipart: slug, titulo, subtitulo, item (3 to 5 times), pdfPath and
 * pagina (one JPEG per page of the PDF, in order, up to about 4 MB in all).
 */
export async function POST(request: NextRequest) {
  const refused = refuseUnlessAgent(request);
  if (refused) return refused;

  try {
    const form = await request.formData().catch(() => {
      throw new InputError("Envie multipart com slug, titulo, subtitulo, item, pdfPath e pagina.");
    });
    const imagens = form.getAll("pagina");
    if (imagens.some((p) => !(p instanceof File))) throw new InputError("O campo pagina leva o arquivo da imagem.");

    const db = await createServiceClient();
    const salva = await salvarPagina(db, await resolveWorkspaceId(db), {
      slug: form.get("slug"),
      titulo: form.get("titulo"),
      subtitulo: form.get("subtitulo"),
      itens: form.getAll("item"),
      pdfPath: form.get("pdfPath"),
      paginas: await Promise.all((imagens as File[]).map(async (p) => new Uint8Array(await p.arrayBuffer()))),
      corrigirNoAr: form.get("corrigirNoAr") === "true",
    });
    return NextResponse.json(salva, { status: 201 });
  } catch (error) {
    return errorResponse(error, "save material page");
  }
}
