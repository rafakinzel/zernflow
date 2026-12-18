/**
 * The free materials served at materiais.thiagoborrelli.com/<slug>.
 *
 * One entry per material. There is deliberately no page listing them all:
 * a list would let people skip the sign-up (Rafa, 18/12/2026).
 *
 * `tagIds` are ActiveCampaign tag ids (the API takes ids, not names).
 * `teste: true` keeps the page out of search engines and marks it as the
 * pilot: its sign-ups carry the "teste" tag. They also join the
 * newsletter, so check who is a real person before deleting any.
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
}

const WORKSPACE_TB = "951b3f81-06f9-40a2-b071-21698f02ce40";

/**
 * ActiveCampaign list "Newsletter" (id 4): everybody who comes from Instagram
 * goes there (Rafa, 20/11/2026). Joining sends the welcome e-mail (automation
 * 19) and the weekly letter, which the sign-up form says.
 */
export const AC_LISTA_NEWSLETTER = "4";

/** ActiveCampaign field "Instagram" (id 21), created 18/12/2026. */
export const AC_CAMPO_INSTAGRAM = "21";

const ISCAS: Isca[] = [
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
      "https://thiagoborrelli.com/material/2026-12/1796455243566-isca-organizar-antes-de-janeiro.pdf",
    paginas: [1, 2, 3, 4, 5, 6, 7].map((n) => `/materiais/teste/pag-${n}.jpg`),
    tagIds: ["150", "151"],
    teste: true,
  },
];

export function acharIsca(slug: string): Isca | null {
  return ISCAS.find((i) => i.slug === slug) ?? null;
}
