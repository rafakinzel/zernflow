import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { createFakeSupabase } from "@/lib/flow-engine/fake-supabase";
import { buildDesiredTriggers } from "@/lib/flow-triggers";
import { materiaisDoFlow } from "@/lib/materiais/conferir-link";
import { InputError, buildCommentToDmFlow, grupoDoFlow } from "./flow-template";
import { createDraftFlow } from "./store";
import { buildMapa } from "./mapa";

type Db = SupabaseClient<Database>;
const PDF = "https://thiagoborrelli.com/material/2026-12/1-guia.pdf";
const input = {
  keyword: "ETF",
  message: "Aqui está o material.",
  botao: "Baixar o material",
  pdfUrl: PDF,
  convite: {
    palavra: "IMERSAO",
    abertura: "Posso te mandar o material por aqui?",
    botaoAbertura: "Quero o material",
    message: "Quero te fazer um convite. Quer participar?",
    botao: "Quero participar",
    jaInscrito: "A gente se vê na imersão, hein?",
    grupoUrl: "https://chat.whatsapp.com/abc",
  },
};
const GRUPO = "https://chat.whatsapp.com/LpwqkFdrkNDGJ1GHs8p0VO";
const EVENTO = "22222222-2222-2222-2222-222222222222";

function evento(no_ar = true, lista = "26", grupo: string | null = GRUPO) {
  const keywords = [{ value: "IMERSAO", matchType: "exact" }];
  return {
    flows: [{
      id: EVENTO,
      name: "Imersão",
      status: no_ar ? "published" : "draft",
      created_via: null,
      nodes: [
        { id: "t", type: "trigger", data: { triggerType: "comment_keyword", keywords } },
        { id: "oi", type: "sendMessage", data: { messages: [{ text: "Vamos iniciar sua inscrição?" }] } },
        ...(grupo ? [{ id: "vip", type: "sendMessage", data: { messages: [{ text: "Entra no grupo", buttons: [{ type: "url", title: "Entrar no grupo VIP", url: grupo }] }] } }] : []),
        { id: "ac", type: "action", data: { actionType: "activeCampaign", listId: lista } },
      ],
      edges: [{ id: "e", source: "t", target: "oi" }],
    }],
    triggers: [{ id: "k", flow_id: EVENTO, type: "keyword", config: { keywords }, is_active: no_ar }],
  };
}

describe("a material that invites to the event", () => {
  const flow = buildCommentToDmFlow(input, EVENTO, "26");
  const nodes = flow.nodes as any[];
  const edges = flow.edges as any[];
  const no = (nome: string) => nodes.find((n) => n.id.endsWith(`_central_${nome}`));

  it("holds together: every step reached, every button with its own exit", () => {
    const ids = new Set(nodes.map((n) => n.id));
    for (const e of edges) expect(ids.has(e.source) && ids.has(e.target)).toBe(true);
    for (const n of nodes) {
      if (n.type === "condition") {
        expect(edges.filter((e) => e.source === n.id).map((e) => e.sourceHandle).sort()).toEqual(["no", "yes"]);
      }
      if (n.type !== "trigger") expect(edges.some((e) => e.target === n.id), n.id).toBe(true);
      if (!n.data.waitForReply) continue;
      for (const b of n.data.messages.flatMap((m: any) => m.buttons)) {
        expect(edges.some((e) => e.source === n.id && e.sourceHandle === b.payload)).toBe(true);
      }
    }
    expect(buildDesiredTriggers(nodes, "f")).toHaveLength(1);
    // The check at publish still finds the PDF, now on the second message.
    expect(materiaisDoFlow(nodes)).toEqual(["pdf:2026-12/1-guia.pdf"]);
  });

  it("gives two materials different button payloads", () => {
    const outro = buildCommentToDmFlow({ ...input, keyword: "SUPER" }, EVENTO).nodes as any[];
    const payloads = (ns: any[]) => ns.flatMap((n) => n.data.messages ?? []).flatMap((m: any) => m.buttons ?? []).map((b: any) => b.payload).filter(Boolean);
    expect(payloads(outro).some((p: string) => payloads(nodes).includes(p))).toBe(false);
  });

  it("refuses an invitation with a piece missing, a link in it, or no PDF button", () => {
    const com = (convite: object, resto: object = {}) => () =>
      buildCommentToDmFlow({ ...input, ...resto, convite: { ...input.convite, ...convite } } as any, EVENTO);
    expect(com({ message: "" })).toThrow(InputError);
    expect(com({ jaInscrito: undefined })).toThrow(InputError);
    expect(com({ botao: "Quero participar da imersão" })).toThrow(InputError);
    expect(com({ abertura: `Toma: ${PDF}` })).toThrow(InputError);
    expect(com({}, { botao: undefined })).toThrow(InputError);
    expect(com({}, { levaPara: "FA" })).toThrow(InputError);
    expect(() => buildCommentToDmFlow(input)).toThrow(InputError);
  });
});

describe("creating it through the door", () => {
  function comId(rows: Record<string, unknown[]>) {
    const fake = createFakeSupabase({ rows });
    const from = fake.client.from;
    fake.client.from = (table: string) => ({
      ...from(table),
      insert: (payload: unknown) => {
        const q: any = from(table).insert(payload);
        q.single = () => Promise.resolve({ data: { id: "novo" }, error: null });
        return q;
      },
    });
    return fake;
  }

  it("makes a draft with the trigger off, pointing at the event's flow", async () => {
    const db = comId(evento());
    const criado = await createDraftFlow(db.client as unknown as Db, "ws", input);
    expect(criado).toMatchObject({ status: "draft", triggerActive: false, convite: { flowId: EVENTO, flowNome: "Imersão", reconheceInscritos: true } });
    const flow = db.on("flows", "insert")[0].payload as any;
    const lembrete = flow.nodes.find((n: any) => n.id.endsWith("lembrete"));
    expect(lembrete.data.messages[0].buttons).toEqual([{ type: "url", title: "Entrar no grupo VIP", url: GRUPO }]);
    expect(flow.status).toBe("draft");
    expect((db.on("triggers", "insert")[0].payload as any).is_active).toBe(false);

    const mapa = await buildMapa(
      createFakeSupabase({ rows: { flows: [{ ...flow, id: "novo" }, ...evento().flows], triggers: evento().triggers } }).client as unknown as Db,
      "ws"
    );
    expect(mapa.ligacoes).toContainEqual({ de: "novo", para: EVENTO, como: "vai_para_flow" });
  });

  it.each(["", "30"])("refuses an event that signs up to another list (%j), and writes nothing", async (lista) => {
    const db = comId(evento(true, lista));
    await expect(createDraftFlow(db.client as unknown as Db, "ws", input)).rejects.toThrow(/lista do lançamento atual/);
    expect(db.on("flows", "insert")).toHaveLength(0);
  });

  it("refuses while the event's flow is off, and writes nothing", async () => {
    const db = comId(evento(false));
    await expect(createDraftFlow(db.client as unknown as Db, "ws", input)).rejects.toBeInstanceOf(InputError);
    expect(db.calls.every((c) => c.op === "select")).toBe(true);
  });

  it("refuses an event whose flow has no VIP group, and writes nothing", async () => {
    const db = comId(evento(true, "26", null));
    await expect(createDraftFlow(db.client as unknown as Db, "ws", input)).rejects.toThrow(/grupo VIP/);
    expect(db.on("flows", "insert")).toHaveLength(0);
  });

  it("takes the VIP group from the event's flow, and only when there is one", () => {
    const flow = (...urls: string[]) => [
      { data: { messages: [{ text: "a", buttons: urls.map((url) => ({ type: "url", title: "Entrar no grupo VIP", url })) }] } },
      { data: { messages: [{ text: "b", buttons: [{ type: "url", title: "Site", url: "https://thiagoborrelli.com" }] }] } },
    ];
    expect(grupoDoFlow(flow(GRUPO, GRUPO + "/"))).toEqual({ grupo: GRUPO });
    expect(grupoDoFlow(flow())).toEqual({ erro: "nenhum" });
    expect(grupoDoFlow(flow(GRUPO, "https://chat.whatsapp.com/Outro"))).toEqual({ erro: "varios" });
  });

  it("sends the event's VIP group to whoever is signed up, whatever an old routine asks", () => {
    const nodes = buildCommentToDmFlow(
      {
        ...input,
        convite: {
          ...input.convite,
          grupoUrl: undefined,
          agendaUrl: "https://calendar.google.com/x",
          jaInscrito: "Boora! Dia 13 de janeiro. Adicione na agenda para não esquecer. Até lá!",
        },
      } as any,
      EVENTO,
      "26",
      GRUPO
    ).nodes as any[];
    const lembrete = nodes.find((n) => n.id.endsWith("lembrete")).data.messages[0];
    expect(lembrete.text).toBe("Boora! Dia 13 de janeiro. Se ainda não entrou no grupo VIP, entra pelo botão abaixo. Até lá!");
    expect(lembrete.buttons).toEqual([{ type: "url", title: "Entrar no grupo VIP", url: GRUPO }]);
    expect(JSON.stringify(nodes)).not.toContain("calendar.google");
  });
});
