import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { acharIsca, podeAbrir, AC_CAMPO_INSTAGRAM, AC_LISTA_MATERIAIS, type Isca } from "@/lib/materiais/iscas";
import { lerCodigo } from "@/lib/materiais/codigo";
import { addTagToContact, getWorkspaceCredentials } from "@/lib/activecampaign";
import { inscreverNaLista, salvarNoActiveCampaign } from "@/lib/materiais/contato-ac";
import { validarCadastro } from "@/lib/materiais/validar";

/**
 * Sign-up from a material page: name and e-mail go to ActiveCampaign with the
 * material's tags and, when the link carried a valid code, the Instagram @ of
 * the contact who tapped the button. Public by design; the guards are a
 * hidden field robots fill and a cap per address, high enough for a shared
 * Wi-Fi or a mobile carrier's address.
 */

const LIMITE_POR_HORA = 30;

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  const supabase = await createServiceClient();
  let isca: Isca | null;
  try {
    isca = await acharIsca(supabase, String(body.slug ?? ""));
  } catch (error) {
    console.error("[materiais] page not read:", error);
    return NextResponse.json({ error: "Não deu para salvar agora. Tenta de novo em instantes." }, { status: 503 });
  }
  if (!isca || !podeAbrir(isca, body.previa)) {
    return NextResponse.json({ error: "Material não encontrado." }, { status: 404 });
  }

  const resultado = validarCadastro(body);
  if (resultado.robo) {
    console.warn("[materiais] hidden field filled, sign-up not saved:", isca.slug);
    return NextResponse.json({ ok: true, pdfUrl: isca.pdfUrl }); // say nothing to a robot
  }
  if (!resultado.ok) return NextResponse.json({ error: resultado.erro }, { status: 400 });
  const { nome, email } = resultado;

  // Rafa and Thiago trying the form before approving it: nothing is saved.
  if (isca.previa) return NextResponse.json({ ok: true, pdfUrl: isca.pdfUrl });

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  // Keyed, so the stored value cannot be turned back into an address by trying them all.
  const segredo = process.env.MATERIAIS_SECRET;
  if (!segredo) console.error("[materiais] MATERIAIS_SECRET is missing: no cap per address and no @");
  const ipHash = ip && segredo ? createHmac("sha256", segredo).update(`ip:${ip}`).digest("hex").slice(0, 32) : null;
  if (ipHash) {
    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await supabase
      .from("analytics_events")
      .select("id", { count: "exact", head: true })
      .eq("event_type", "material_signup")
      .gte("created_at", desde)
      .contains("metadata", { ip_hash: ipHash });
    if ((count ?? 0) >= LIMITE_POR_HORA) {
      return NextResponse.json({ error: "Muitos cadastros seguidos. Tenta de novo daqui a pouco." }, { status: 429 });
    }
  }

  // The contact behind the code, only if it belongs to this material's workspace.
  let contactId: string | null = null;
  let instagram: string | null = null;
  const idDoCodigo = lerCodigo(typeof body.c === "string" ? body.c : null);
  if (idDoCodigo) {
    const { data: contato } = await supabase
      .from("contacts")
      .select("id")
      .eq("id", idDoCodigo)
      .eq("workspace_id", isca.workspaceId)
      .maybeSingle();
    if (contato) {
      contactId = contato.id;
      const { data: canal } = await supabase
        .from("contact_channels")
        .select("platform_username")
        .eq("contact_id", contato.id)
        .not("platform_username", "is", null)
        .limit(1)
        .maybeSingle();
      instagram = canal?.platform_username ? `@${canal.platform_username.replace(/^@/, "")}` : null;
    }
  }

  const credentials = await getWorkspaceCredentials(supabase, isca.workspaceId);
  if (!credentials) {
    console.error("[materiais] ActiveCampaign is not connected for", isca.workspaceId);
    return NextResponse.json({ error: "Não deu para salvar agora. Tenta de novo em instantes." }, { status: 503 });
  }

  let acId: string;
  try {
    acId = await salvarNoActiveCampaign(credentials, {
      nome,
      email,
      instagram,
      campoInstagram: AC_CAMPO_INSTAGRAM,
    });
  } catch (error) {
    console.error("[materiais] ActiveCampaign sync failed:", error);
    return NextResponse.json({ error: "Não deu para salvar agora. Tenta de novo em instantes." }, { status: 502 });
  }

  for (const tagId of isca.tagIds) {
    try {
      await addTagToContact(credentials, { contactId: acId, tagId });
    } catch (error) {
      console.error(`[materiais] contact ${acId} saved but tag ${tagId} was not applied:`, error);
    }
  }

  try {
    await inscreverNaLista(credentials, acId, AC_LISTA_MATERIAIS);
  } catch (error) {
    console.error(`[materiais] contact ${acId} saved but not added to the list:`, error);
  }

  const { error: erroEvento } = await supabase.from("analytics_events").insert({
    workspace_id: isca.workspaceId,
    contact_id: contactId,
    event_type: "material_signup",
    metadata: { slug: isca.slug, com_instagram: Boolean(instagram), ip_hash: ipHash },
  });
  if (erroEvento) console.error("[materiais] sign-up saved but not counted:", erroEvento);

  return NextResponse.json({ ok: true, pdfUrl: isca.pdfUrl });
}
