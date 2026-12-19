import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { createTag, getWorkspaceCredentials, listTags } from "@/lib/activecampaign";
import { ehCaminhoDeMaterial } from "@/lib/materiais/arquivo";
import { InputError } from "./flow-template";
import { ConflictError, iscaPath, ISCAS_BUCKET, NotFoundError } from "./store";

type Db = SupabaseClient<Database>;

/**
 * The sign-up pages of the free materials (Rafa, 19/12/2026).
 *
 * The routine creates a page as a preview, which opens only with its own
 * token; Rafa and Thiago see it with the post. After they approve, the page
 * goes live and gets its ActiveCampaign tag. Being live sends nobody there:
 * the flow whose button links to it is still turned on by Rafa.
 */

const SITE = "https://materiais.thiagoborrelli.com";
const SLUG = /^[a-z0-9][a-z0-9-]{1,38}$/;
const RESERVADOS = new Set(["teste", "material", "materiais", "api"]);
const LIMITE = { titulo: 90, subtitulo: 260, item: 140 };

export interface EntradaDePagina {
  slug: unknown;
  titulo: unknown;
  subtitulo: unknown;
  itens: unknown[];
  pdfPath: unknown;
  paginas: Uint8Array[];
  /** Rafa asked to fix a page that is already live. */
  corrigirNoAr: boolean;
}

function texto(valor: unknown, campo: string, limite: number): string {
  const limpo = typeof valor === "string" ? valor.replace(/\s+/g, " ").trim() : "";
  if (!limpo) throw new InputError(`${campo} é obrigatório.`);
  if (limpo.length > limite) throw new InputError(`${campo} tem ${limpo.length} caracteres; o máximo é ${limite}.`);
  return limpo;
}

export function validarPagina(entrada: EntradaDePagina) {
  const slug = typeof entrada.slug === "string" ? entrada.slug.trim() : "";
  if (!SLUG.test(slug) || RESERVADOS.has(slug)) {
    throw new InputError("slug precisa ter de 2 a 39 letras minúsculas sem acento, números ou hífen (ex.: organizar).");
  }
  // The lead reads the address (Rafa, 07/12/2026).
  if (slug.split("-").includes("isca")) throw new InputError('O slug não pode ter a palavra "isca": a pessoa lê o endereço.');
  if (entrada.itens.length < 3 || entrada.itens.length > 5) throw new InputError("Mande de 3 a 5 itens.");
  if (typeof entrada.pdfPath !== "string" || !ehCaminhoDeMaterial(entrada.pdfPath)) {
    throw new InputError("pdfPath precisa ser o path que a rota /iscas devolveu.");
  }
  if (entrada.paginas.length < 1 || entrada.paginas.length > 12) {
    throw new InputError("Mande de 1 a 12 imagens no campo pagina, na ordem do PDF.");
  }
  for (const [i, bytes] of entrada.paginas.entries()) {
    if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
      throw new InputError(`A imagem ${i + 1} não é um JPEG.`);
    }
  }
  return {
    slug,
    titulo: texto(entrada.titulo, "titulo", LIMITE.titulo),
    subtitulo: texto(entrada.subtitulo, "subtitulo", LIMITE.subtitulo),
    itens: entrada.itens.map((item, i) => texto(item, `item ${i + 1}`, LIMITE.item)),
    pdfPath: entrada.pdfPath,
  };
}

export function linkDoBotao(slug: string): string {
  return `${SITE}/${slug}?c={{codigo_lead}}`;
}

function resposta(slug: string, status: string, token: string) {
  return status === "no_ar"
    ? { slug, estado: "no_ar", pagina: `${SITE}/${slug}`, linkDoBotao: linkDoBotao(slug) }
    : { slug, estado: "previa", previa: `${SITE}/${slug}?previa=${token}`, linkDoBotao: linkDoBotao(slug) };
}

async function ler(db: Db, workspaceId: string, slug: string) {
  const { data, error } = await db
    .from("material_pages")
    .select("*")
    .eq("slug", slug)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/** Creates the page as a preview, or replaces what is in it. */
export async function salvarPagina(db: Db, workspaceId: string, entrada: EntradaDePagina) {
  const limpa = validarPagina(entrada);
  const atual = await ler(db, workspaceId, limpa.slug);
  if (atual?.status === "no_ar" && !entrada.corrigirNoAr) {
    throw new ConflictError(
      "Essa página já está no ar. Isca nova pede outro slug; correção pedida pela Rafa vai com corrigirNoAr=true.",
      []
    );
  }

  const { data: pdf, error: pdfError } = await db.storage.from(ISCAS_BUCKET).exists(limpa.pdfPath);
  if (pdfError || !pdf) throw new InputError("Não achei o PDF desse pdfPath: suba antes pela rota /iscas.");

  const paginas: string[] = [];
  for (const [i, bytes] of entrada.paginas.entries()) {
    const path = iscaPath(`${limpa.slug}-pag-${i + 1}`).replace(/\.pdf$/, ".jpg");
    const { error } = await db.storage
      .from(ISCAS_BUCKET)
      .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
    if (error) throw new Error(error.message);
    paginas.push(path);
  }

  const conteudo = {
    titulo: limpa.titulo,
    subtitulo: limpa.subtitulo,
    itens: limpa.itens,
    pdf_path: limpa.pdfPath,
    paginas,
  };
  if (atual) {
    // Same state as read: a preview approved in between is not changed unseen.
    const { data, error } = await db
      .from("material_pages")
      .update({ ...conteudo, updated_at: new Date().toISOString() })
      .eq("slug", limpa.slug)
      .eq("workspace_id", workspaceId)
      .eq("updated_at", atual.updated_at)
      .select("slug");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new ConflictError("A página mudou enquanto você salvava: leia de novo e repita.", []);
    return resposta(limpa.slug, atual.status, atual.previa_token);
  }

  const token = randomBytes(16).toString("hex");
  const { error } = await db
    .from("material_pages")
    .insert({ slug: limpa.slug, workspace_id: workspaceId, previa_token: token, ...conteudo });
  if (error) throw new Error(error.message);
  return resposta(limpa.slug, "previa", token);
}

/** Opens an approved page to the public, with its own ActiveCampaign tag. */
export async function porPaginaNoAr(db: Db, workspaceId: string, slug: string) {
  const atual = await ler(db, workspaceId, slug);
  if (!atual) throw new NotFoundError("Página não encontrada.");
  if (atual.status === "no_ar") return resposta(slug, "no_ar", atual.previa_token);

  const credentials = await getWorkspaceCredentials(db, workspaceId);
  if (!credentials) throw new Error("O ActiveCampaign não está ligado: a página continua em prévia.");
  const nome = `isca-${slug}`;
  const existente = (await listTags(credentials)).find((t) => t.name.toLowerCase() === nome);
  const tagId = existente?.id ?? (await createTag(credentials, nome));

  const { data, error } = await db
    .from("material_pages")
    .update({ status: "no_ar", ac_tag_id: tagId, updated_at: new Date().toISOString() })
    .eq("slug", slug)
    .eq("workspace_id", workspaceId)
    .eq("updated_at", atual.updated_at)
    .select("slug");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new ConflictError("A página mudou enquanto ia ao ar: leia de novo e repita.", []);
  return { ...resposta(slug, "no_ar", atual.previa_token), etiqueta: nome };
}

/** The page's state and its two counts. No contact data. */
export async function verPagina(db: Db, workspaceId: string, slug: string) {
  const atual = await ler(db, workspaceId, slug);
  if (!atual) throw new NotFoundError("Página não encontrada.");
  const contar = async (evento: string) => {
    const { count, error } = await db
      .from("analytics_events")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("event_type", evento)
      .contains("metadata", { slug });
    if (error) throw new Error(error.message);
    return count ?? 0;
  };
  const [visitas, cadastros] = await Promise.all([contar("material_view"), contar("material_signup")]);
  return { ...resposta(slug, atual.status, atual.previa_token), titulo: atual.titulo, visitas, cadastros };
}
