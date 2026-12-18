import { acharIsca } from "./iscas";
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
}

export interface ProblemaDeLink {
  mensagem: string;
  /** A repeated material can be on purpose; a link that does not open cannot. */
  podeConfirmar: boolean;
}

const PDF = /^https:\/\/(?:(?:www\.|materiais\.)?thiagoborrelli\.com\/material|[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/iscas)\/([^?#]+)/i;
const PAGINA = /^https:\/\/materiais\.thiagoborrelli\.com\/([^/?#]+)\/?(?:[?#]|$)/i;

/** The materials a flow hands out, one key each, whichever address was used. */
export function materiaisDoFlow(nodes: unknown): string[] {
  const achados = new Set<string>();
  const olhar = (valor: unknown) => {
    if (typeof valor === "string") {
      for (const link of valor.match(/https:\/\/[^\s"'<>)]+/gi) ?? []) {
        const pdf = PDF.exec(link)?.[1];
        const pagina = PAGINA.exec(link)?.[1];
        if (pdf) achados.add(`pdf:${pdf}`);
        else if (pagina) achados.add(`pagina:${pagina.toLowerCase()}`);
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
 * The flow that already hands out one of this flow's materials under another
 * word. The same word means a newer version of the same flow, which is fine.
 */
export function flowComOMesmoMaterial(flow: FlowParaConferir, outros: FlowParaConferir[]): FlowParaConferir | null {
  const materiais = materiaisDoFlow(flow.nodes);
  if (materiais.length === 0) return null;
  const palavras = palavrasDoFlow(flow.nodes);
  return (
    outros.find(
      (o) =>
        o.id !== flow.id &&
        materiaisDoFlow(o.nodes).some((m) => materiais.includes(m)) &&
        !palavrasDoFlow(o.nodes).some((p) => palavras.includes(p))
    ) ?? null
  );
}

async function naoAbre(material: string): Promise<boolean> {
  if (material.startsWith("pagina:")) return !acharIsca(material.slice("pagina:".length));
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
  confirmado: boolean
): Promise<ProblemaDeLink | null> {
  for (const material of materiaisDoFlow(flow.nodes)) {
    if (await naoAbre(material)) {
      return {
        mensagem: "O flow não foi publicado: o link do material não abre. Confira o endereço no botão da mensagem.",
        podeConfirmar: false,
      };
    }
  }
  if (confirmado) return null;
  const repetido = flowComOMesmoMaterial(flow, outros);
  if (!repetido) return null;
  return {
    mensagem: `O flow não foi publicado: o link entrega o mesmo material do flow "${repetido.name}". Se você duplicou aquele flow, falta trocar o link no botão da mensagem.`,
    podeConfirmar: true,
  };
}
