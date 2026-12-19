import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ac = vi.hoisted(() => ({ getWorkspaceCredentials: vi.fn(), listTags: vi.fn(), createTag: vi.fn() }));
vi.mock("@/lib/activecampaign", () => ac);

import { porPaginaNoAr, salvarPagina, validarPagina, type EntradaDePagina } from "./paginas";
import { buildCommentToDmFlow } from "./flow-template";
import { podeAbrir } from "@/lib/materiais/iscas";

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const base: EntradaDePagina = {
  slug: "organizar",
  titulo: "  4 coisas   para organizar ",
  subtitulo: "Um checklist",
  itens: ["um", "dois", "três"],
  pdfPath: "2026-12/1-organizar.pdf",
  paginas: [JPG, JPG],
  corrigirNoAr: false,
};

/** One row of material_pages, with the filters the code uses. */
function banco(linha: any = null, pdfExiste = true) {
  const estado = { linha, subidas: [] as string[] };
  const db: any = {
    storage: {
      from: () => ({
        exists: async () => ({ data: pdfExiste, error: null }),
        upload: async (p: string) => (estado.subidas.push(p), { error: null }),
      }),
    },
    from: () => {
      const filtros: [string, unknown][] = [];
      let patch: any = null;
      const bate = () => estado.linha && filtros.every(([k, v]) => estado.linha[k] === v);
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => (filtros.push([k, v]), q),
        maybeSingle: async () => ({ data: bate() ? { ...estado.linha } : null, error: null }),
        update: (p: any) => ((patch = p), q),
        insert: async (r: any) => ((estado.linha = { status: "previa", ac_tag_id: null, updated_at: "t0", ...r }), { error: null }),
        then: (ok: any) => {
          const ok2 = bate();
          if (ok2) estado.linha = { ...estado.linha, ...patch };
          return Promise.resolve({ data: ok2 ? [{ slug: "x" }] : [], error: null }).then(ok);
        },
      };
      return q;
    },
  };
  return { db, estado };
}

beforeEach(() => {
  ac.getWorkspaceCredentials.mockResolvedValue({ baseUrl: "x", apiKey: "y" });
  ac.listTags.mockResolvedValue([]);
  ac.createTag.mockResolvedValue("200");
});
afterEach(() => vi.clearAllMocks());

describe("material pages made by the team", () => {
  it("starts as a preview that opens only with its token", async () => {
    const { db, estado } = banco();
    const r: any = await salvarPagina(db, "w", base);
    expect(r.estado).toBe("previa");
    expect(r.previa).toBe(`https://materiais.thiagoborrelli.com/organizar?previa=${estado.linha.previa_token}`);
    expect(r.linkDoBotao).toBe("https://materiais.thiagoborrelli.com/organizar?c={{codigo_lead}}");
    expect(estado.linha.titulo).toBe("4 coisas para organizar");
    expect(estado.subidas).toHaveLength(2);
    expect(estado.subidas[0]).toMatch(/^\d{4}-\d{2}\/\d+-organizar-pag-1\.jpg$/);
    const isca = { previa: estado.linha.previa_token } as any;
    expect(podeAbrir(isca, undefined)).toBe(false);
    expect(podeAbrir(isca, "outro")).toBe(false);
    expect(podeAbrir(isca, estado.linha.previa_token)).toBe(true);
    expect(podeAbrir({} as any, undefined)).toBe(true);
  });

  it("keeps the preview link when the content is adjusted", async () => {
    const { db, estado } = banco();
    const a: any = await salvarPagina(db, "w", base);
    const b: any = await salvarPagina(db, "w", { ...base, titulo: "Outro" });
    expect(b.previa).toBe(a.previa);
    expect(estado.linha.titulo).toBe("Outro");
  });

  it("goes live with its own tag, once, and then refuses an unasked change", async () => {
    const { db, estado } = banco();
    await salvarPagina(db, "w", base);
    const r: any = await porPaginaNoAr(db, "w", "organizar");
    expect(r).toMatchObject({ estado: "no_ar", etiqueta: "isca-organizar" });
    expect(estado.linha).toMatchObject({ status: "no_ar", ac_tag_id: "200" });
    await porPaginaNoAr(db, "w", "organizar");
    expect(ac.createTag).toHaveBeenCalledTimes(1);
    await expect(salvarPagina(db, "w", base)).rejects.toThrow("já está no ar");
    expect((await salvarPagina(db, "w", { ...base, corrigirNoAr: true })).estado).toBe("no_ar");
  });

  it("reuses a tag that exists and stays a preview when ActiveCampaign fails", async () => {
    const { db, estado } = banco();
    await salvarPagina(db, "w", base);
    ac.listTags.mockRejectedValueOnce(new Error("fora"));
    await expect(porPaginaNoAr(db, "w", "organizar")).rejects.toThrow("fora");
    expect(estado.linha.status).toBe("previa");
    ac.listTags.mockResolvedValue([{ id: "9", name: "isca-organizar" }]);
    await porPaginaNoAr(db, "w", "organizar");
    expect(estado.linha.ac_tag_id).toBe("9");
    expect(ac.createTag).not.toHaveBeenCalled();
  });

  it("refuses what would make a broken page", async () => {
    for (const ruim of [
      { slug: "Teste 1" },
      { slug: "teste" },
      { slug: "isca-super" },
      { titulo: "" },
      { titulo: "x".repeat(91) },
      { itens: ["um"] },
      { pdfPath: "../x.pdf" },
      { paginas: [] },
      { paginas: [new Uint8Array([1, 2, 3])] },
    ]) {
      expect(() => validarPagina({ ...base, ...ruim })).toThrow();
    }
    await expect(salvarPagina(banco(null, false).db, "w", base)).rejects.toThrow("Não achei o PDF");
  });

  it("only makes a flow to a page with the person's code on a button", () => {
    const flow = { keyword: "NOVA", message: "Oi", botao: "Baixar", pdfUrl: "https://materiais.thiagoborrelli.com/nova?c={{codigo_lead}}" };
    expect(JSON.stringify(buildCommentToDmFlow(flow as any))).toContain("nova?c={{codigo_lead}}");
    expect(() => buildCommentToDmFlow({ ...flow, pdfUrl: "https://materiais.thiagoborrelli.com/nova" } as any)).toThrow("codigo_lead");
    expect(() => buildCommentToDmFlow({ ...flow, botao: undefined } as any)).toThrow("botao");
  });
});
