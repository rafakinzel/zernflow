import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import type { FlowExecutionContext } from "@/lib/flow-engine/types";
import { createFakeSupabase } from "@/lib/flow-engine/fake-supabase";
import { buildDesiredTriggers } from "@/lib/flow-triggers";
import { materiaisDoFlow } from "@/lib/materiais/conferir-link";
import { InputError, buildCommentToDmFlow } from "./flow-template";
import { createDraftFlow } from "./store";
import { buildMapa } from "./mapa";

const { sendMessage, sendPrivateReply } = vi.hoisted(() => ({
  sendMessage: vi.fn(async (_args: Record<string, unknown>) => ({ messageId: "m1" })),
  sendPrivateReply: vi.fn(async (_args: Record<string, unknown>) => undefined),
}));
vi.mock("@/lib/messaging", () => ({
  createMessagingProvider: () => ({ sendMessage, sendPrivateReply }),
}));
const { executeFlow, resumeSession } = await import("@/lib/flow-engine/engine");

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
  },
};
const EVENTO = "22222222-2222-2222-2222-222222222222";

function evento(no_ar = true) {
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
      ],
      edges: [{ id: "e", source: "t", target: "oi" }],
    }],
    triggers: [{ id: "k", flow_id: EVENTO, type: "keyword", config: { keywords }, is_active: no_ar }],
  };
}

beforeEach(() => vi.clearAllMocks());

describe("a material that invites to the event", () => {
  const flow = buildCommentToDmFlow(input, EVENTO);
  const nodes = flow.nodes as any[];
  const edges = flow.edges as any[];
  const no = (nome: string) => nodes.find((n) => n.id.endsWith(`_central_${nome}`));

  it("holds together: every step reached, every button with its own exit", () => {
    const ids = new Set(nodes.map((n) => n.id));
    for (const e of edges) expect(ids.has(e.source) && ids.has(e.target)).toBe(true);
    for (const n of nodes) {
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

  it("runs: ask, deliver on the tap, wait, invite, hand over to the event", async () => {
    let atual: any = { id: "flow-1", nodes, edges, status: "published" };
    const base = () => createFakeSupabase({
      rows: {
        flows: [atual],
        channels: [{ platform: "instagram", late_account_id: "acct-1" }],
        conversations: [{ late_conversation_id: "lc-1" }],
        contacts: [{ last_interaction_at: new Date().toISOString() }],
        workspaces: [{ late_api_key_encrypted: "enc:v1:fake" }],
        flow_sessions: [{ id: "sess-1" }],
        analytics_events: [],
        messages: [],
      },
    });
    const ctx = (extra: object) => ({
      workspaceId: "ws", flowId: "flow-1", channelId: "ch", contactId: "c", conversationId: "conv",
      incomingMessage: {}, variables: { comment_id: "c-1", post_id: "p-1" }, ...extra,
    }) as unknown as FlowExecutionContext;
    const sessao = (node: string, waiting: boolean) => ({
      id: "sess-1", flow_id: "flow-1", contact_id: "c", channel_id: "ch", current_node_id: node,
      status: "active", waiting_for_input: waiting, variables: { comment_id: "c-1", post_id: "p-1" },
    }) as any;

    // 1. The comment: one private reply, with the button and no link.
    await executeFlow(base().client as unknown as Db, ctx({ triggerId: "t", sourceCommentLogId: "log" }));
    expect(sendPrivateReply).toHaveBeenCalledTimes(1);
    expect(sendPrivateReply.mock.calls[0][0]).toMatchObject({
      text: input.convite.abertura,
      buttons: [{ type: "postback", title: "Quero o material", payload: "ISCA_ETF_MATERIAL" }],
    });
    expect(sendMessage).not.toHaveBeenCalled();

    // 2. The tap: the material goes out, then the wait is scheduled.
    const toque = base();
    await resumeSession(toque.client as unknown as Db, sessao(no("abertura").id, true), ctx({ incomingMessage: { postbackPayload: "ISCA_ETF_MATERIAL" } }));
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(sendMessage.mock.calls[0][0])).toContain(PDF);
    const job = toque.on("scheduled_jobs", "insert").map((c) => c.payload as any).find((p) => p.type === "resume_flow");
    const espera = new Date(job.run_at).getTime() - Date.now();
    expect(espera).toBeGreaterThan(100_000);
    expect(espera).toBeLessThanOrEqual(120_000);

    // 3. The wait is over: the invitation.
    await resumeSession(base().client as unknown as Db, sessao(no("espera").id, false), ctx({}));
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[1][0]).toMatchObject({ message: { text: input.convite.message } });

    // 4. The yes: the event's flow starts, as a plain DM.
    const sim = base();
    const original = sim.client.from;
    sim.client.from = (table: string) => {
      const q = original(table);
      if (table !== "flows") return q;
      return { ...q, select: (...a: unknown[]) => {
        const b: any = q.select(...a);
        const eq = b.eq;
        b.eq = (col: string, val: string) => {
          if (col === "id") {
            const alvo = val === EVENTO ? evento().flows[0] : atual;
            b.single = () => Promise.resolve({ data: alvo, error: null });
          }
          eq(col, val);
          return b;
        };
        return b;
      } };
    };
    await resumeSession(sim.client as unknown as Db, sessao(no("convite").id, true), ctx({ incomingMessage: { postbackPayload: "ISCA_ETF_EVENTO" } }));
    expect(sendMessage).toHaveBeenCalledTimes(3);
    expect(sendMessage.mock.calls[2][0]).toMatchObject({ message: { text: "Vamos iniciar sua inscrição?" } });
    expect(sendPrivateReply).toHaveBeenCalledTimes(1);
  });

  it("refuses an invitation with a piece missing, a link in it, or no PDF button", () => {
    const com = (convite: object, resto: object = {}) => () =>
      buildCommentToDmFlow({ ...input, ...resto, convite: { ...input.convite, ...convite } } as any, EVENTO);
    expect(com({ message: "" })).toThrow(InputError);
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
    expect(criado).toMatchObject({ status: "draft", triggerActive: false, convite: { flowId: EVENTO, flowNome: "Imersão" } });
    const flow = db.on("flows", "insert")[0].payload as any;
    expect(flow.status).toBe("draft");
    expect((db.on("triggers", "insert")[0].payload as any).is_active).toBe(false);

    const mapa = await buildMapa(
      createFakeSupabase({ rows: { flows: [{ ...flow, id: "novo" }, ...evento().flows], triggers: evento().triggers } }).client as unknown as Db,
      "ws"
    );
    expect(mapa.ligacoes).toContainEqual({ de: "novo", para: EVENTO, como: "vai_para_flow" });
  });

  it("refuses while the event's flow is off, and writes nothing", async () => {
    const db = comId(evento(false));
    await expect(createDraftFlow(db.client as unknown as Db, "ws", input)).rejects.toBeInstanceOf(InputError);
    expect(db.calls.every((c) => c.op === "select")).toBe(true);
  });
});
