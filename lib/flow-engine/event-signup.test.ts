import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import type { FlowExecutionContext } from "./types";
import { createFakeSupabase } from "./fake-supabase";
import { buildCommentToDmFlow } from "@/lib/central-agent/flow-template";

/**
 * The lead magnet of a launch's sign-up window, run through the real engine:
 * the material, the invitation, and the person who is already signed up.
 */

const { sendMessage, sendPrivateReply } = vi.hoisted(() => ({
  sendMessage: vi.fn(async (_args: Record<string, unknown>) => ({ messageId: "m1" })),
  sendPrivateReply: vi.fn(async (_args: Record<string, unknown>) => undefined),
}));
vi.mock("@/lib/messaging", () => ({
  createMessagingProvider: () => ({ sendMessage, sendPrivateReply }),
}));
const { executeFlow, resumeSession } = await import("./engine");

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
    agendaUrl: "https://calendar.google.com/calendar/render?action=TEMPLATE",
  },
};
const EVENTO = "22222222-2222-2222-2222-222222222222";

function evento(no_ar = true, lista = "26") {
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
        { id: "ac", type: "action", data: { actionType: "activeCampaign", listId: lista } },
      ],
      edges: [{ id: "e", source: "t", target: "oi" }],
    }],
    triggers: [{ id: "k", flow_id: EVENTO, type: "keyword", config: { keywords }, is_active: no_ar }],
  };
}

beforeEach(() => vi.clearAllMocks());

describe("a material that invites to the event", () => {
  const { nodes, edges } = buildCommentToDmFlow(input, EVENTO, "26") as { nodes: any[]; edges: any[] };
  const no = (nome: string) => nodes.find((n) => n.id.endsWith(`_central_${nome}`));

  it("runs: ask, deliver on the tap, wait, invite, hand over to the event", async () => {
    let atual: any = { id: "flow-1", nodes, edges, status: "published" };
    const base = (extra: Record<string, unknown[]> = {}, errors: Record<string, { code: string; message: string }> = {}) => createFakeSupabase({
      errors,
      rows: {
        sales_signups: [],
        flows: [atual],
        channels: [{ platform: "instagram", late_account_id: "acct-1" }],
        conversations: [{ late_conversation_id: "lc-1" }],
        contacts: [{ last_interaction_at: new Date().toISOString() }],
        workspaces: [{ late_api_key_encrypted: "enc:v1:fake" }],
        flow_sessions: [{ id: "sess-1" }],
        analytics_events: [],
        messages: [],
        ...extra,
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

    // 3b. Someone already signed up to this event: the reminder, no invitation.
    const EMAIL = { contact_custom_fields: [{ field_id: "f", value: " Ana@Exemplo.com ", custom_field_definitions: { slug: "email" } }] };
    const contato = [{ last_interaction_at: new Date().toISOString(), ...EMAIL }];
    const jaInscrita = base({ contacts: contato, sales_signups: [{ id: "s1" }] });
    await resumeSession(jaInscrita.client as unknown as Db, sessao(no("espera").id, false), ctx({}));
    expect(sendMessage.mock.calls[2][0]).toMatchObject({ message: { text: input.convite.jaInscrito } });
    expect(sendMessage).toHaveBeenCalledTimes(3);
    // Asked about this launch's list only, with the e-mail as ActiveCampaign keeps it.
    expect(jaInscrita.asked("sales_signups", "list_id,26")).toBe(true);
    expect(jaInscrita.asked("sales_signups", "email,ana@exemplo.com")).toBe(true);

    // 3c. Left an e-mail but the read for this list finds nothing, or fails:
    // invited like anyone else. (The fake does not filter rows; 3b checks that
    // the read names this list, which is what leaves other launches out.)
    for (const fake of [
      base({ contacts: contato }),
      base({ contacts: contato }, { sales_signups: { code: "X", message: "down" } }),
    ]) {
      sendMessage.mockClear();
      await resumeSession(fake.client as unknown as Db, sessao(no("espera").id, false), ctx({}));
      expect(sendMessage.mock.calls[0][0]).toMatchObject({ message: { text: input.convite.message } });
    }
    sendMessage.mockClear();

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
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][0]).toMatchObject({ message: { text: "Vamos iniciar sua inscrição?" } });
    expect(sendPrivateReply).toHaveBeenCalledTimes(1);
  });
});
