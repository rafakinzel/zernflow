import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conferirMateriais, flowComOMesmoMaterial, materiaisDoFlow } from "./conferir-link";
import { linkSemDesvio } from "./arquivo";
import { destinoDeMateriais } from "./host";

const PDF = "2026-12/1796455243566-isca.pdf";
const flow = (id: string, palavra: string, url: string) => ({
  id,
  name: `Flow ${palavra}`,
  nodes: [
    { type: "trigger", data: { keywords: [{ value: palavra, matchType: "exact" }, { value: `#${palavra}` }] } },
    { type: "sendMessage", data: { messages: [{ text: "oi", buttons: [{ type: "url", title: "Baixar", url }] }] } },
  ],
});
const PAGINAS = [
  {
    slug: "teste",
    pdfUrl: "https://materiais.thiagoborrelli.com/material/2026-12/1796455243566-isca-organizar-antes-de-janeiro.pdf",
  },
  { slug: "nova", pdfUrl: "https://materiais.thiagoborrelli.com/material/2026-12/9-nova.pdf", previa: "abc" },
];
const original = flow("a", "ORGANIZAR", `https://thiagoborrelli.com/material/${PDF}`);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("material links at publish", () => {
  it("sees the same PDF behind any of its addresses", () => {
    const enderecos = [
      `https://thiagoborrelli.com/material/${PDF}`,
      `https://materiais.thiagoborrelli.com/material/${PDF}?x=1`,
      `https://x.supabase.co/storage/v1/object/public/iscas/${PDF}`,
    ];
    for (const e of enderecos) expect(materiaisDoFlow(flow("z", "Z", e).nodes)).toEqual([`pdf:${PDF}`]);
    expect(materiaisDoFlow([{ text: `Baixa em ${enderecos[0]}.` }])).toEqual([`pdf:${PDF}`]);
    // A sign-up page is also the PDF it hands out.
    const pagina = materiaisDoFlow(flow("z", "Z", "https://materiais.thiagoborrelli.com/teste?c={{codigo_lead}}").nodes, PAGINAS);
    expect(pagina).toEqual(["pagina:teste", "pdf:2026-12/1796455243566-isca-organizar-antes-de-janeiro.pdf"]);
  });

  it("refuses a duplicate with a new word and the old link, until confirmed", async () => {
    const copia = flow("b", "NOVA", `https://materiais.thiagoborrelli.com/material/${PDF}`);
    const problema = await conferirMateriais(copia, [original], false);
    expect(problema?.podeConfirmar).toBe(true);
    expect(problema?.mensagem).toContain("Flow ORGANIZAR");
    expect(await conferirMateriais(copia, [original], true)).toBeNull();
  });

  it("refuses a copy that kept the old word next to the new one", () => {
    const copia = flow("b", "NOVA", `https://thiagoborrelli.com/material/${PDF}`);
    copia.nodes.push({ type: "trigger", data: { keywords: [{ value: "ORGANIZAR", matchType: "exact" }] } } as never);
    expect(flowComOMesmoMaterial(copia, [original])?.id).toBe("a");
  });

  it("asks before a new material goes live on a word already on the air", async () => {
    const copia = flow("b", "ORGANIZAR", "https://thiagoborrelli.com/material/2026-12/2-outra.pdf");
    const noAr = { ...original, status: "published" };
    expect((await conferirMateriais(copia, [noAr], false))?.mensagem).toContain("mesma palavra-chave");
    expect(await conferirMateriais(copia, [noAr], true)).toBeNull();
    expect(await conferirMateriais(copia, [{ ...original, status: "draft" }], false)).toBeNull();
  });

  it("shows the word and the link problem together", async () => {
    const copia = flow("b", "ORGANIZAR", `https://thiagoborrelli.com/material/${PDF}`);
    copia.nodes.push({ type: "trigger", data: { keywords: [{ value: "NOVA", matchType: "exact" }] } } as never);
    const problema = await conferirMateriais(copia, [{ ...original, status: "published" }], false);
    expect(problema?.mensagem).toContain("mesma palavra-chave");
    expect(problema?.mensagem).toContain("mesmo material");
  });

  it("refuses a page that does not exist or is still a preview", async () => {
    const para = (slug: string) => flow("b", "NOVA", `https://materiais.thiagoborrelli.com/${slug}?c={{codigo_lead}}`);
    expect((await conferirMateriais(para("nova"), [], true, PAGINAS))?.mensagem).toContain("ainda está em prévia");
    expect((await conferirMateriais(para("sumiu"), [], true, PAGINAS))?.mensagem).toContain("não abre");
    expect(await conferirMateriais(para("teste"), [], false, PAGINAS)).toBeNull();
  });

  it("lets a new version of the same word, a new link and product pages through", () => {
    expect(flowComOMesmoMaterial({ ...original, id: "b" }, [original])).toBeNull();
    expect(flowComOMesmoMaterial(flow("b", "NOVA", "https://thiagoborrelli.com/material/2026-12/2-outra.pdf"), [original])).toBeNull();
    const produto = "https://thiagoborrelli.com/rd-pt/";
    expect(flowComOMesmoMaterial(flow("b", "B", produto), [flow("c", "C", produto)])).toBeNull();
  });

  it("refuses a link that does not open, confirmed or not", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 400 })));
    expect((await conferirMateriais(original, [], true))?.podeConfirmar).toBe(false);
    const pagina = flow("b", "B", "https://materiais.thiagoborrelli.com/nao-existe?c=1");
    expect((await conferirMateriais(pagina, [], true))?.podeConfirmar).toBe(false);
  });

  it("does not block when the storage is out of reach", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await conferirMateriais(original, [], false)).toBeNull();
  });
});

describe("the PDF address", () => {
  it("opens only material files", () => {
    expect(destinoDeMateriais(`/material/${PDF}`).tipo).toBe("seguir");
    expect(destinoDeMateriais("/material/../reels/x.pdf").tipo).toBe("nao_existe");
    expect(destinoDeMateriais("/material/2026-12/x.html").tipo).toBe("nao_existe");
  });

  it("moves a saved link off the redirect", () => {
    expect(linkSemDesvio(`https://thiagoborrelli.com/material/${PDF}`)).toBe(
      `https://materiais.thiagoborrelli.com/material/${PDF}`
    );
  });
});
