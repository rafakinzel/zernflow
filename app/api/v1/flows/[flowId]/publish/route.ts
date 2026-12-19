import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { listarIscas } from "@/lib/materiais/iscas";
import { conferirMateriais, materiaisDoFlow } from "@/lib/materiais/conferir-link";
import { BUILDER_TRIGGER_TYPES, buildDesiredTriggers } from "@/lib/flow-triggers";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ flowId: string }> }
) {
  const { flowId } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .limit(1)
    .single();

  if (!membership)
    return NextResponse.json({ error: "No workspace" }, { status: 404 });

  // Get current flow
  const { data: flow, error } = await supabase
    .from("flows")
    .select("*")
    .eq("id", flowId)
    .eq("workspace_id", membership.workspace_id)
    .single();

  if (error || !flow)
    return NextResponse.json(
      { error: error?.message || "Flow not found" },
      { status: 404 }
    );

  // A duplicated flow whose link nobody changed would send the wrong material
  // (Rafa, 18/12/2026). Paused and archived flows count too.
  const body = await request.json().catch(() => null);
  const { data: outros, error: outrosError } = await supabase
    .from("flows")
    .select("id, name, nodes, status")
    .eq("workspace_id", membership.workspace_id)
    .neq("id", flowId);
  if (outrosError) {
    return NextResponse.json({ error: outrosError.message }, { status: 500 });
  }
  // Only the server reads the pages (00038); membership was checked above.
  const paginas = await listarIscas(await createServiceClient(), membership.workspace_id).catch((e) => {
    console.error("[publish] material pages not read:", e);
    return null;
  });
  // Only a flow that links to a page needs them: the others publish anyway.
  if (!paginas && materiaisDoFlow(flow.nodes).some((m) => m.startsWith("pagina:"))) {
    return NextResponse.json(
      { error: "Não deu para conferir o link do material agora. Tente publicar de novo em instantes." },
      { status: 503 }
    );
  }
  const problema = await conferirMateriais(
    flow,
    outros ?? [],
    body?.materialRepetidoConfirmado === true,
    paginas ?? []
  );
  if (problema) {
    return NextResponse.json(
      { error: problema.mensagem, materialComProblema: true, podeConfirmar: problema.podeConfirmar },
      { status: 409 }
    );
  }

  // Update flow status to published and increment version.
  //
  // The updated row is read back because `updated_at` is stamped by a trigger
  // and this write moves it. The builder guards every save with the
  // `updated_at` it last saw, so returning the pre-update snapshot left the
  // open tab holding a stale value: its next save matched no row, the
  // conflict banner fired, and publishing was stuck until a reload.
  const newVersion = flow.version + 1;
  const { data: published, error: publishError } = await supabase
    .from("flows")
    .update({
      status: "published",
      published_at: new Date().toISOString(),
      version: newVersion,
    })
    .eq("id", flowId)
    .eq("workspace_id", membership.workspace_id)
    .select()
    .single();

  if (publishError || !published) {
    return NextResponse.json(
      { error: publishError?.message || "Could not publish this flow." },
      { status: 500 }
    );
  }

  // Save version snapshot
  await supabase.from("flow_versions").insert({
    flow_id: flowId,
    version: newVersion,
    nodes: flow.nodes,
    edges: flow.edges,
    viewport: flow.viewport,
    name: flow.name,
    published_by: user.id,
  });

  // Sync trigger rows from the flow's trigger nodes into the `triggers` table.
  // The runtime matcher (lib/flow-engine/trigger-matcher.ts) reads triggers.config,
  // but the builder only ever saved keywords into flows.nodes — so triggers configured
  // in the UI never fired in production. Reconcile them here on publish. This includes
  // `comment_keyword`: builder-created rows are workspace-wide (channel_id null), while
  // Growth-tab rows are channel-scoped (channel_id set) and must survive republish —
  // hence the null-channel guard on the delete below. A comment_keyword node with
  // "also match in DMs" emits a second row typed `keyword` (see below), so both rows
  // are reconciled together on every republish.
  const flowNodes = Array.isArray(flow.nodes) ? (flow.nodes as Array<Record<string, unknown>>) : [];
  const desiredTriggers = buildDesiredTriggers(flowNodes, flowId);

  // Reconcile: clear the builder-managed trigger rows for this flow, then insert the
  // fresh set derived from the current node graph (delete-and-reinsert keeps the table
  // in sync with what was published and avoids duplicates on republish). Only
  // null-channel rows are builder-managed; channel-scoped rows belong to the Growth tab.
  await supabase
    .from("triggers")
    .delete()
    .eq("flow_id", flowId)
    .is("channel_id", null)
    .in("type", [...BUILDER_TRIGGER_TYPES]);

  if (desiredTriggers.length > 0) {
    const { error: insertError } = await supabase.from("triggers").insert(desiredTriggers);
    if (insertError) {
      console.error("[publish] Failed to sync triggers from flow nodes:", insertError);
    }
  }

  // Publishing says what the flow does, not which Growth rules are switched
  // on. Reactivating every row for this flow undid the pause button on the
  // Growth tab: a rule turned off there came back on at the next publish,
  // with nothing on screen to say why. The rows rebuilt from the node are
  // inserted active above, so nothing else needs touching.

  return NextResponse.json(published);
}
