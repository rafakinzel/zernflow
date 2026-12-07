import { describe, expect, it } from "vitest";
import { aplicarLinkMaterial, trocarLinksMaterial } from "./link-material";
import { ConflictError } from "./store";
import { InputError } from "./flow-template";

const OLD =
  "https://ymrrzqzxgbvpicdrfnne.supabase.co/storage/v1/object/public/iscas/2026-11/1796008743806-0916e89324a00eda2a29046fcdb795ee.pdf";
const NEW =
  "https://thiagoborrelli.com/material/2026-11/1796008743806-0916e89324a00eda2a29046fcdb795ee.pdf";
const FLOW = "a800d38d-7df3-4109-a12c-f31d79cd7b62";

const nodesWithButton = [
  { id: "t", type: "trigger", data: { triggerType: "comment_keyword", keywords: ["LUCRO"] } },
  {
    id: "m",
    type: "sendMessage",
    data: {
      messages: [
        {
          text: "Faala! Toca no botão 👇",
          buttons: [
            { type: "url", title: "Quero o checklist", url: OLD },
            { type: "url", title: "Verto", url: "https://vertowealth.com.au/" },
          ],
        },
      ],
    },
  },
];

describe("swapping the PDF link", () => {
  it("moves a storage link to thiagoborrelli.com/material/ with the same path", () => {
    const { nodes, trocas } = trocarLinksMaterial(nodesWithButton);
    expect(trocas).toEqual([{ de: OLD, para: NEW }]);
    const buttons = (nodes as any)[1].data.messages[0].buttons;
    expect(buttons[0].url).toBe(NEW);
    expect(buttons[1].url).toBe("https://vertowealth.com.au/");
  });

  it("also fixes a link written in the text of a flow with no button", () => {
    const { nodes, trocas } = trocarLinksMaterial([
      { id: "m", type: "sendMessage", data: { messages: [{ text: `Aqui: ${OLD}` }] } },
    ]);
    expect(trocas).toHaveLength(1);
    expect((nodes as any)[0].data.messages[0].text).toBe(`Aqui: ${NEW}`);
  });

  it("leaves a flow already on the new link untouched", () => {
    const { trocas } = trocarLinksMaterial([{ data: { url: NEW } }]);
    expect(trocas).toEqual([]);
  });

  it("does not touch the reels bucket or any other storage link", () => {
    const reel = OLD.replace("/iscas/", "/reels/");
    const { trocas } = trocarLinksMaterial([{ data: { url: reel } }]);
    expect(trocas).toEqual([]);
  });
});

/** A database just big enough for the rules of a write to a flow. */
function db(opts: {
  status?: string;
  triggerActive?: boolean;
  running?: boolean;
  written?: boolean;
  backupFails?: boolean;
  nodes?: unknown;
}) {
  const writes: Array<{ table: string; op: string; payload: unknown; filters: string[] }> = [];
  const flow = {
    id: FLOW,
    name: "Central TB · LUCRO",
    status: opts.status ?? "draft",
    version: 1,
    published_at: null,
    updated_at: "2026-12-05T07:30:00Z",
    created_via: "central_tb",
    nodes: opts.nodes ?? nodesWithButton,
  };
  const rows: Record<string, unknown[]> = {
    flows: [flow],
    triggers: [{ id: "tr", type: "comment_keyword", config: { keywords: ["LUCRO"] }, is_active: !!opts.triggerActive }],
    flow_sessions: opts.running ? [{ id: "s" }] : [],
  };
  const client = {
    from(table: string) {
      const filters: string[] = [];
      let op = "select";
      let payload: unknown;
      const answer = () => {
        if (op === "insert") return { data: null, error: opts.backupFails ? { message: "boom" } : null };
        if (op === "update") return { data: opts.written === false ? [] : [{ id: FLOW }], error: null };
        return { data: rows[table] ?? [], error: null };
      };
      const c: any = {
        select: () => c,
        eq: (k: string, v: unknown) => (filters.push(`${k}=${v}`), c),
        limit: () => c,
        insert: (p: unknown) => ((op = "insert"), (payload = p), writes.push({ table, op, payload, filters }), c),
        update: (p: unknown) => ((op = "update"), (payload = p), writes.push({ table, op, payload, filters }), c),
        maybeSingle: () => Promise.resolve({ data: (answer().data as unknown[])[0] ?? null, error: null }),
        then: (res: any, rej: any) => Promise.resolve(answer()).then(res, rej),
      };
      return c;
    },
  };
  return { client: client as any, writes };
}

describe("applying the swap to a flow", () => {
  it("backs the flow up, then writes guarded on updated_at", async () => {
    const d = db({});
    const out = await aplicarLinkMaterial(d.client, "ws", FLOW);
    expect(out).toMatchObject({ mudou: true, trocas: [{ de: OLD, para: NEW }] });
    expect(d.writes.map((w) => `${w.table}:${w.op}`)).toEqual(["zf_flow_backups:insert", "flows:update"]);
    expect(d.writes[1].filters).toContain("updated_at=2026-12-05T07:30:00Z");
  });

  it("refuses a flow that is on", async () => {
    const d = db({ status: "published", triggerActive: true });
    await expect(aplicarLinkMaterial(d.client, "ws", FLOW)).rejects.toBeInstanceOf(InputError);
    expect(d.writes).toEqual([]);
  });

  it("refuses while someone is in the middle of the flow", async () => {
    const d = db({ running: true });
    await expect(aplicarLinkMaterial(d.client, "ws", FLOW)).rejects.toBeInstanceOf(InputError);
    expect(d.writes).toEqual([]);
  });

  it("changes nothing when the backup fails", async () => {
    const d = db({ backupFails: true });
    await expect(aplicarLinkMaterial(d.client, "ws", FLOW)).rejects.toThrow(/nada foi trocado/);
    expect(d.writes.map((w) => w.op)).toEqual(["insert"]);
  });

  it("gives up, without forcing, when Rafa saved in between", async () => {
    const d = db({ written: false });
    await expect(aplicarLinkMaterial(d.client, "ws", FLOW)).rejects.toBeInstanceOf(ConflictError);
  });

  it("writes nothing when there is no storage link left", async () => {
    const d = db({ nodes: [{ data: { url: NEW } }] });
    expect(await aplicarLinkMaterial(d.client, "ws", FLOW)).toMatchObject({ mudou: false });
    expect(d.writes).toEqual([]);
  });
});
