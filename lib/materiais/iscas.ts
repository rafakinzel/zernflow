import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { MATERIAL_BASE } from "./arquivo";

/**
 * The free materials served at materiais.thiagoborrelli.com/<slug>.
 *
 * One row of `material_pages` per material, written by the Central's routines
 * (lib/central-agent/paginas.ts); the pilot page is the only one kept here. There is deliberately no page listing them all:
 * a list would let people skip the sign-up (Rafa, 18/12/2026).
 *
 * `tagIds` are ActiveCampaign tag ids (the API takes ids, not names).
 * `teste: true` keeps the page out of search engines and marks it as the
 * pilot: its sign-ups carry the "teste" tag. Check who is a
 * real person before deleting any.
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
  teste?: boolean;
  /** Set while the page waits for approval: it opens only with this token. */
  previa?: string;
}

const WORKSPACE_TB = "951b3f81-06f9-40a2-b071-21698f02ce40";

/**
 * ActiveCampaign list "Materiais digitais (iscas)" (id 27): everybody who signs
 * up for a material, and only them. Not the newsletter, which is for people who
 * asked for the letters (Rafa, 18/12/2026). Which material is in the tags.
 */
export const AC_LISTA_MATERIAIS = "27";

/** ActiveCampaign field "Instagram" (id 21), created 18/12/2026. */
export const AC_CAMPO_INSTAGRAM = "21";

const PILOTO: Isca[] = [
  {
    slug: "teste",
    workspaceId: WORKSPACE_TB,
    titulo: "4 coisas para organizar o seu dinheiro antes de janeiro",
    subtitulo:
      "Um checklist com espaço pra você colocar as suas contas, pra quem mora na Austrália e quer entrar em 2027 sabendo por onde começar.",
    itens: [
      "Quanto custa o seu mês, com a média dos últimos 3 meses",
      "Quantos meses a sua reserva aguenta",
      "Onde deixar a reserva pra ela render e não sumir nas compras",
      "Quanto investir por mês em 2027, decidido com a cabeça fria",
    ],
    pdfUrl:
      "https://materiais.thiagoborrelli.com/material/2026-12/1796455243566-isca-organizar-antes-de-janeiro.pdf",
    paginas: [1, 2, 3, 4, 5, 6, 7].map((n) => `/materiais/teste/pag-${n}.jpg`),
    tagIds: ["150", "151"],
    teste: true,
  },
];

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
  const piloto = PILOTO.find((i) => i.slug === slug);
  if (piloto) return piloto;
  const { data, error } = await db.from("material_pages").select("*").eq("slug", slug).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? daLinha(data) : null;
}

/** Every page of the workspace, for the check at publish. */
export async function listarIscas(db: SupabaseClient<Database>, workspaceId: string): Promise<Isca[]> {
  const { data, error } = await db.from("material_pages").select("*").eq("workspace_id", workspaceId);
  if (error) throw new Error(error.message);
  return [...PILOTO.filter((i) => i.workspaceId === workspaceId), ...(data ?? []).map(daLinha)];
}

/** A page waiting for approval opens only with its own token. */
export function podeAbrir(isca: Isca, token: unknown): boolean {
  return !isca.previa || token === isca.previa;
}
