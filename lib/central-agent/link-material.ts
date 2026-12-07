import type { SupabaseClient } from "@supabase/supabase-js";
import { CENTRAL_CREATED_VIA } from "./flow-template";
import {
  ConflictError,
  ISCAS_BUCKET,
  MATERIAL_BASE_URL,
  NotFoundError,
  getAgentFlowState,
} from "./store";
import { InputError } from "./flow-template";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any>;

/**
 * Moves the PDF links of a flow the Central made from the storage host to
 * Thiago's domain (Rafa, 07/12/2026): `…/storage/v1/object/public/iscas/<path>`
 * becomes `https://thiagoborrelli.com/material/<path>`. The file is the same;
 * a Cloudflare redirect sends the new address to it.
 *
 * Only a storage link to the `iscas` bucket is touched: a product page or any
 * other link Rafa put on the flow stays as it is. Nothing is sent in the
 * request, so there is no link to get wrong.
 */
const STORAGE_ISCA = new RegExp(
  `https://[a-z0-9-]+\\.supabase\\.co/storage/v1/object/public/${ISCAS_BUCKET}/([A-Za-z0-9._/-]+)`,
  "g"
);

export interface LinkTroca {
  de: string;
  para: string;
}

/** The new graph and what changed. Pure: never touches the database. */
export function trocarLinksMaterial(nodes: unknown): { nodes: unknown; trocas: LinkTroca[] } {
  const trocas: LinkTroca[] = [];
  const swap = (text: string) =>
    text.replace(STORAGE_ISCA, (de: string, path: string) => {
      const para = MATERIAL_BASE_URL + path;
      trocas.push({ de, para });
      return para;
    });
  const walk = (value: unknown): unknown => {
    if (typeof value === "string") return swap(value);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v)]));
    }
    return value;
  };
  return { nodes: walk(nodes), trocas };
}

/**
 * Applies the swap to one flow, under the rules in CLAUDE.md for writing to a
 * flow outside the builder: never a flow that is on (a live comment trigger)
 * or that someone is in the middle of; a snapshot in `zf_flow_backups` first;
 * the write guarded on `updated_at`, so a save Rafa made in between is never
 * overwritten.
 */
export async function aplicarLinkMaterial(db: Db, workspaceId: string, flowId: string) {
  const state = await getAgentFlowState(db as never, workspaceId, flowId);
  if (state.state === "ativo") {
    throw new InputError("O flow está no ar: a Central não mexe em flow ligado. A Rafa troca no Borrelli Chat.");
  }
  if (state.state === "arquivado") throw new NotFoundError("O flow está arquivado.");

  const { data: flow, error } = await db
    .from("flows")
    .select("id, nodes, updated_at")
    .eq("id", flowId)
    .eq("workspace_id", workspaceId)
    .eq("created_via", CENTRAL_CREATED_VIA)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!flow) throw new NotFoundError("Flow não encontrado entre os criados pela Central.");

  const { nodes, trocas } = trocarLinksMaterial(flow.nodes);
  if (trocas.length === 0) return { flowId, trocas, mudou: false };

  const { data: running, error: runningError } = await db
    .from("flow_sessions")
    .select("id")
    .eq("flow_id", flowId)
    .eq("status", "active")
    .limit(1);
  if (runningError) throw new Error(runningError.message);
  if ((running ?? []).length > 0) {
    throw new InputError("Tem alguém no meio deste flow agora: tente de novo mais tarde.");
  }

  const { error: backupError } = await db.from("zf_flow_backups").insert({
    flow_id: flowId,
    note: "Central: link do PDF trocado para thiagoborrelli.com/material/ (Rafa, 07/12/2026)",
    snapshot: { nodes: flow.nodes, updated_at: flow.updated_at },
  });
  if (backupError) throw new Error(`Cópia de segurança falhou, nada foi trocado: ${backupError.message}`);

  const { data: written, error: writeError } = await db
    .from("flows")
    .update({ nodes, updated_at: new Date().toISOString() })
    .eq("id", flowId)
    .eq("updated_at", flow.updated_at)
    .select("id");
  if (writeError) throw new Error(writeError.message);
  if (!written || (Array.isArray(written) && written.length === 0)) {
    throw new ConflictError("A Rafa salvou o flow agora há pouco: leia de novo e repita.", []);
  }
  return { flowId, trocas, mudou: true };
}
