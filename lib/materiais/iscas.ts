import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { MATERIAL_BASE } from "./arquivo";

/**
 * The free materials served at materiais.thiagoborrelli.com/<slug>.
 *
 * One row of `material_pages` per material, written by the Central's routines
 * (lib/central-agent/paginas.ts). There is deliberately no page listing them all: a list would let people skip the sign-up (Rafa, 18/12/2026).
 *
 * `tagIds` are ActiveCampaign tag ids (the API takes ids, not names).
 */

export interface Isca {
  slug: string;
  workspaceId: string;
  titulo: string;
  subtitulo: string;
  /** What the person gets, in Thiago's words, one line each. */
  itens: string[];
  pdfUrl: string;
  /** Page previews, in order, from /public. */
  paginas: string[];
  tagIds: string[];
  /** Set while the page waits for approval: it opens only with this token. */
  previa?: string;
}

/**
 * ActiveCampaign list "Materiais digitais (iscas)" (id 27): everybody who signs
 * up for a material, and only them. Not the newsletter, which is for people who
 * asked for the letters (Rafa, 18/12/2026). Which material is in the tags.
 */
export const AC_LISTA_MATERIAIS = "27";

/** ActiveCampaign field "Instagram" (id 21), created 18/12/2026. */
export const AC_CAMPO_INSTAGRAM = "21";

type Linha = Database["public"]["Tables"]["material_pages"]["Row"];

function daLinha(l: Linha): Isca {
  return {
    slug: l.slug,
    workspaceId: l.workspace_id,
    titulo: l.titulo,
    subtitulo: l.subtitulo,
    itens: l.itens,
    pdfUrl: MATERIAL_BASE + l.pdf_path,
    paginas: l.paginas.map((p) => `/material/${p}`),
    tagIds: l.ac_tag_id ? [l.ac_tag_id] : [],
    previa: l.status === "previa" ? l.previa_token : undefined,
  };
}

/** A page by its slug, whatever its state. Throws when the database is out of reach. */
export async function acharIsca(db: SupabaseClient<Database>, slug: string): Promise<Isca | null> {
  const { data, error } = await db.from("material_pages").select("*").eq("slug", slug).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? daLinha(data) : null;
}

/** Every page of the workspace, for the check at publish. */
export async function listarIscas(db: SupabaseClient<Database>, workspaceId: string): Promise<Isca[]> {
  const { data, error } = await db.from("material_pages").select("*").eq("workspace_id", workspaceId);
  if (error) throw new Error(error.message);
  return (data ?? []).map(daLinha);
}

/** A page waiting for approval opens only with its own token. */
export function podeAbrir(isca: Isca, token: unknown): boolean {
  return !isca.previa || token === isca.previa;
}
