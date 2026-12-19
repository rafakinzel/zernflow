import type { Isca } from "./iscas";
import { ehCaminhoDeMaterial, enderecoDoArquivo } from "./arquivo";

/**
 * Checked when a flow is published (Rafa, 18/12/2026): the team makes a new
 * material's flow by duplicating another one, and a link nobody changed would
 * hand people the wrong material.
 *
 * Only links to free materials are looked at. A product page is shared by
 * several flows on purpose.
 */

export interface FlowParaConferir {
  id: string;
  name: string;
  nodes: unknown;
  status?: string;
}

export interface ProblemaDeLink {
  mensagem: string;
  /** A repeated material can be on purpose; a link that does not open cannot. */
  podeConfirmar: boolean;
}

/** What the check needs to know about a sign-up page. */
export type PaginaConhecida = Pick<Isca, "slug" | "pdfUrl" | "previa">;

const PDF = /^https?:\/\/(?:(?:www\.|materiais\.)?thiagoborrelli\.com\/material|[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/iscas)\/([^?#]+)/i;
const PAGINA = /^https?:\/\/materiais\.thiagoborrelli\.com\/([^/?#]+)\/?(?:[?#]|$)/i;

/**
 * The materials a flow hands out, whichever address was used. A sign-up page
 * also counts as the PDF it gives, so the two are seen as the same material.
 */
export function materiaisDoFlow(nodes: unknown, paginas: PaginaConhecida[] = []): string[] {
  const achados = new Set<string>();
  const olhar = (valor: unknown) => {
    if (typeof valor === "string") {
      for (const achado of valor.match(/https?:\/\/[^\s"'<>)]+/gi) ?? []) {
        const link = achado.replace(/[.,;:!]+$/, ""); // end of a sentence, not of the link
        const pdf = PDF.exec(link)?.[1];
        const pagina = PAGINA.exec(link)?.[1];
        if (pdf) achados.add(`pdf:${pdf}`);
        else if (pagina) {
          achados.add(`pagina:${pagina}`);
          const doPdf = PDF.exec(paginas.find((p) => p.slug === pagina)?.pdfUrl ?? "")?.[1];
          if (doPdf) achados.add(`pdf:${doPdf}`);
        }
      }
    } else if (Array.isArray(valor)) valor.forEach(olhar);
    else if (valor && typeof valor === "object") Object.values(valor).forEach(olhar);
  };
  olhar(nodes);
  return [...achados];
}

/** The words that start a flow, compared without case, accents or "#". */
export function palavrasDoFlow(nodes: unknown): string[] {
  const palavras = new Set<string>();
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (node?.type !== "trigger") continue;
    for (const lista of [node.data?.keywords, node.data?.config?.keywords]) {
      for (const k of Array.isArray(lista) ? lista : []) {
        const valor = typeof k === "string" ? k : k?.value;
        if (typeof valor !== "string") continue;
        const limpa = valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^#/, "").trim().toLowerCase();
        if (limpa) palavras.add(limpa);
      }
    }
  }
  return [...palavras];
}

/**
 * The flow that already hands out one of this flow's materials. Exactly the
 * same words mean a newer version of the same flow, which is fine; a copy that
 * got a new word and kept the old one is not.
 */
export function flowComOMesmoMaterial(
  flow: FlowParaConferir,
  outros: FlowParaConferir[],
  paginas: PaginaConhecida[] = []
): FlowParaConferir | null {
  const materiais = materiaisDoFlow(flow.nodes, paginas);
  if (materiais.length === 0) return null;
  const palavras = palavrasDoFlow(flow.nodes).sort().join("|");
  return (
    outros.find(
      (o) =>
        o.id !== flow.id &&
        materiaisDoFlow(o.nodes, paginas).some((m) => materiais.includes(m)) &&
        (!palavras || palavrasDoFlow(o.nodes).sort().join("|") !== palavras)
    ) ?? null
  );
}

/** Another flow on the air with one of this material flow's words: both would answer. */
export function flowNoArComAMesmaPalavra(flow: FlowParaConferir, outros: FlowParaConferir[]): FlowParaConferir | null {
  if (materiaisDoFlow(flow.nodes).length === 0) return null;
  const palavras = palavrasDoFlow(flow.nodes);
  return (
    outros.find(
      (o) => o.id !== flow.id && o.status === "published" && palavrasDoFlow(o.nodes).some((p) => palavras.includes(p))
    ) ?? null
  );
}

async function naoAbre(material: string, paginas: PaginaConhecida[]): Promise<boolean> {
  if (material.startsWith("pagina:")) return !paginas.some((p) => `pagina:${p.slug}` === material);
  const caminho = material.slice("pdf:".length);
  if (!ehCaminhoDeMaterial(caminho)) return true;
  const endereco = enderecoDoArquivo(caminho);
  if (!endereco) return false;
  try {
    const r = await fetch(endereco, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) });
    return r.status >= 400 && r.status < 500;
  } catch (error) {
    // Storage out of reach says nothing about the link: do not block on it.
    console.error("[materiais] could not check the link:", error);
    return false;
  }
}

/** What is wrong with the flow's material links, or null when it can go live. */
export async function conferirMateriais(
  flow: FlowParaConferir,
  outros: FlowParaConferir[],
  confirmado: boolean,
  paginas: PaginaConhecida[] = []
): Promise<ProblemaDeLink | null> {
  for (const material of materiaisDoFlow(flow.nodes, paginas)) {
    if (paginas.some((p) => p.previa && `pagina:${p.slug}` === material)) {
      return {
        mensagem:
          "O flow não foi publicado: a página do material ainda está em prévia e não abre para o público. Aprove o post na Central e avise a Duda, que coloca a página no ar.",
        podeConfirmar: false,
      };
    }
    if (await naoAbre(material, paginas)) {
      return {
        mensagem: "O flow não foi publicado: o link do material não abre. Confira o endereço na mensagem e no botão.",
        podeConfirmar: false,
      };
    }
  }
  if (confirmado) return null;
  // Both at once: one confirmation covers everything, so it must show everything.
  const avisos: string[] = [];
  const mesmaPalavra = flowNoArComAMesmaPalavra(flow, outros);
  if (mesmaPalavra) {
    avisos.push(
      `O "${mesmaPalavra.name}" já está no ar com a mesma palavra-chave: troque a palavra no gatilho ou pause o outro flow.`
    );
  }
  const repetido = flowComOMesmoMaterial(flow, outros, paginas);
  if (repetido) {
    avisos.push(
      `Este flow e o "${repetido.name}" entregam o mesmo material: se um é cópia do outro, falta trocar o link no botão da mensagem.`
    );
  }
  if (avisos.length === 0) return null;
  return {
    mensagem: `O flow não foi publicado, porque a pessoa pode receber o material errado. ${avisos.join(" ")} Se for de propósito, confirme dentro do flow, ao clicar em publicar.`,
    podeConfirmar: true,
  };
}
