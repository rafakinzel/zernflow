"use client";

import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Node,
  type Edge,
  type NodeTypes,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, Rocket, Loader2, History, Play, Download, Trash2, AlertTriangle, Pause, LayoutGrid, Undo2, Redo2, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { createClient } from "@/lib/supabase/client";
import { layoutFlow } from "@/lib/flow-layout";
import type { NodeStat } from "@/lib/flow-engine/node-stats";
import { nodeDestinations } from "@/lib/flow-destinations";
import type { Database, FlowStatus, Json } from "@/lib/types/database";

import { NodePalette } from "./node-palette";
import { TriggerNode } from "./nodes/trigger-node";
import { SendMessageNode } from "./nodes/send-message-node";
import { ConditionNode } from "./nodes/condition-node";
import { DelayNode } from "./nodes/delay-node";
import { ActionNode } from "./nodes/action-node";
import { AiResponseNode } from "./nodes/AiResponseNode";
import { NodeConfigSidebar } from "./panels/NodeConfigSidebar";
import { VersionHistoryPanel } from "./panels/VersionHistoryPanel";
import { TestPanel } from "./panels/TestPanel";
import { ConversationPanel } from "./panels/ConversationPanel";

type Flow = Database["public"]["Tables"]["flows"]["Row"];

/**
 * What each branch of a node means, written on the line itself.
 *
 * Without this a reader has to click an edge to find out whether it is the
 * yes or the no, which on a flow of this size means clicking a lot.
 */
const HANDLE_LABELS: Record<string, string> = {
  yes: "Yes",
  true: "Yes",
  no: "No",
  false: "No",
  reply: "Replied",
  timeout: "No reply",
};

/** How many edits back undo can reach. */
const UNDO_LIMIT = 50;

interface GraphSnapshot {
  nodes: Node[];
  edges: Edge[];
}

const nodeTypes: NodeTypes = {
  trigger: TriggerNode,
  sendMessage: SendMessageNode,
  condition: ConditionNode,
  delay: DelayNode,
  action: ActionNode,
  aiResponse: AiResponseNode,
};

interface FlowCanvasProps {
  flow: Flow;
}

let nodeId = 0;
function getNodeId() {
  return `node_${Date.now()}_${nodeId++}`;
}

function getDefaultData(type: string, actionType?: string): Record<string, unknown> {
  switch (type) {
    case "trigger":
      return { triggerType: "keyword", keywords: [] };
    case "sendMessage":
      return { messages: [] };
    case "condition":
      return { conditions: [], logic: "and" };
    case "delay":
      return { duration: 5, unit: "minutes" };
    case "aiResponse":
      return { systemPrompt: "", model: "openai/gpt-4o-mini", temperature: 0.7, maxTokens: 500, contextMessages: 10 };
    case "action":
      return { actionType: actionType || "addTag" };
    default:
      return {};
  }
}

function FlowCanvasInner({ flow }: FlowCanvasProps) {
  const router = useRouter();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();
  const supabase = createClient();

  const initialNodes: Node[] = Array.isArray(flow.nodes)
    ? (flow.nodes as unknown as Node[])
    : [];
  const initialEdges: Edge[] = Array.isArray(flow.edges)
    ? (flow.edges as unknown as Edge[])
    : [];

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [flowName, setFlowName] = useState(flow.name);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [nodeStats, setNodeStats] = useState<Record<string, NodeStat> | null>(
    null
  );
  const [versionPanelOpen, setVersionPanelOpen] = useState(false);
  const [testPanelOpen, setTestPanelOpen] = useState(false);
  const [conversationOpen, setConversationOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** The row's updated_at as this tab loaded it; the guard against stale saves. */
  const [baseUpdatedAt, setBaseUpdatedAt] = useState(flow.updated_at);
  const [conflict, setConflict] = useState(false);
  /** Why the server refused to publish a material link. */
  const [linkProblem, setLinkProblem] = useState<{ text: string; canConfirm: boolean } | null>(null);
  /** Kept locally so the badge and the Pause button react without a reload. */
  const [flowStatus, setFlowStatus] = useState<FlowStatus>(flow.status);
  const [pausing, setPausing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const selectedNode = selectedNodeId
    ? nodes.find((n) => n.id === selectedNodeId) || null
    : null;

  // Past graph states, newest last. Kept here rather than derived from React
  // Flow's own change events because a single drag fires dozens of them and
  // undo should step back one edit, not one pixel.
  const past = useRef<GraphSnapshot[]>([]);
  const future = useRef<GraphSnapshot[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const snapshot = useCallback((): GraphSnapshot => {
    return {
      nodes: nodes.map((n) => ({ ...n, position: { ...n.position } })),
      edges: edges.map((e) => ({ ...e })),
    };
  }, [nodes, edges]);

  /** Call before a change worth undoing. */
  const checkpoint = useCallback(() => {
    past.current = [...past.current.slice(-(UNDO_LIMIT - 1)), snapshot()];
    future.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, [snapshot]);

  const undo = useCallback(() => {
    const previous = past.current.pop();
    if (!previous) return;
    future.current = [...future.current, snapshot()];
    setNodes(previous.nodes);
    setEdges(previous.edges);
    setCanUndo(past.current.length > 0);
    setCanRedo(true);
  }, [snapshot, setNodes, setEdges]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current = [...past.current, snapshot()];
    setNodes(next.nodes);
    setEdges(next.edges);
    setCanUndo(true);
    setCanRedo(future.current.length > 0);
  }, [snapshot, setNodes, setEdges]);

  const autoArrange = useCallback(() => {
    const positions = layoutFlow(nodes, edges);
    if (Object.keys(positions).length === 0) return;
    checkpoint();
    setNodes((nds) =>
      nds.map((n) => (positions[n.id] ? { ...n, position: positions[n.id] } : n))
    );
  }, [nodes, edges, checkpoint, setNodes]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(`/api/v1/flows/${flow.id}/stats`);
        if (!res.ok || cancelled) return;
        const body = await res.json();
        if (!cancelled) setNodeStats(body.stats ?? null);
      } catch {
        // The canvas is for editing. Numbers failing to load is not an error
        // worth putting in front of someone mid-edit.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [flow.id]);

  /**
   * Numbers ride on the rendered copy of a node, never on the saved one.
   * Merging them into `nodes` would persist last month's counts into the
   * flow definition on the next autosave.
   */
  const nodesWithStats = useMemo(() => {
    // Derived from the graph as it stands, so an edge dragged a second ago
    // is already reflected. Recomputing beats storing it and going stale.
    const destinations = nodeDestinations(
      nodes as unknown as Parameters<typeof nodeDestinations>[0],
      edges as unknown as Parameters<typeof nodeDestinations>[1]
    );

    return nodes.map((node) => ({
      ...node,
      data: {
        ...node.data,
        exits: destinations[node.id] ?? [],
        ...(nodeStats?.[node.id] ? { stats: nodeStats[node.id] } : {}),
      },
    }));
  }, [nodes, edges, nodeStats]);

  /**
   * Edge labels are derived rather than stored, so a handle renamed in code
   * never leaves stale wording saved on a flow, and what gets saved stays the
   * plain edge the engine reads.
   */
  const labelledEdges = useMemo(
    () =>
      edges.map((edge) => {
        const label = edge.sourceHandle
          ? HANDLE_LABELS[edge.sourceHandle]
          : undefined;
        if (!label) return edge;
        return {
          ...edge,
          label,
          labelShowBg: true,
          labelBgPadding: [6, 2] as [number, number],
          labelBgBorderRadius: 4,
          labelStyle: { fill: "var(--muted-foreground)", fontSize: 10 },
          labelBgStyle: { fill: "var(--card)", stroke: "var(--border)" },
        };
      }),
    [edges]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() !== "z") return;
      // Let the browser handle undo inside whatever the person is typing in.
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo]);

  const onConnect = useCallback(
    (connection: Connection) => {
      checkpoint();
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            animated: true,
            style: { stroke: "var(--border)", strokeWidth: 2 },
          },
          eds
        )
      );
    },
    [setEdges, checkpoint]
  );

  const onDragOver = useCallback((event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: DragEvent) => {
      event.preventDefault();

      const raw = event.dataTransfer.getData("application/reactflow");
      if (!raw) return;

      const { type, nodeType, actionType } = JSON.parse(raw) as {
        type: string;
        nodeType: string;
        actionType?: string;
      };

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const newNode: Node = {
        id: getNodeId(),
        type,
        position,
        data: getDefaultData(type, actionType || nodeType),
      };

      checkpoint();
      setNodes((nds) => [...nds, newNode]);
    },
    [screenToFlowPosition, setNodes, checkpoint]
  );

  const onNodeClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      setSelectedNodeId(node.id);
    },
    []
  );

  const onPaneClick = useCallback(() => {
    setSelectedNodeId(null);
  }, []);

  const onNodeDataChange = useCallback(
    (nodeId: string, newData: Record<string, unknown>) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === nodeId ? { ...n, data: newData } : n
        )
      );
    },
    [setNodes]
  );

  const closeSidebar = useCallback(() => {
    setSelectedNodeId(null);
  }, []);

  const deleteNode = useCallback(
    (nodeId: string) => {
      checkpoint();
      setNodes((nds) => nds.filter((n) => n.id !== nodeId));
      setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
      setSelectedNodeId(null);
    },
    [setNodes, setEdges, checkpoint]
  );

  /**
   * Copies nodes with their configuration, so a Smart Delay set to an hour or
   * a fully wired message does not have to be rebuilt by hand each time.
   *
   * With several nodes selected it copies the wiring between them too, which
   * is how a whole stretch of a flow gets reused. Triggers are left out: two
   * published triggers on the same keyword would both answer the same
   * comment, so a trigger is always placed deliberately, never by copy.
   *
   * @param ids nodes to copy; defaults to the current selection
   */
  const duplicateNodes = useCallback(
    (ids?: string[]) => {
      checkpoint();
      setNodes((nds) => {
        const wanted = ids?.length
          ? nds.filter((n) => ids.includes(n.id))
          : nds.filter((n) => n.selected);
        const source = wanted.filter((n) => n.type !== "trigger");
        if (source.length === 0) return nds;

        const idMap = new Map<string, string>();
        const copies = source.map((n) => {
          const newId = getNodeId();
          idMap.set(n.id, newId);
          return {
            ...n,
            id: newId,
            // structuredClone so the copy's config is independent: a shared
            // reference would make editing the copy change the original.
            data: structuredClone(n.data),
            position: { x: n.position.x + 48, y: n.position.y + 48 },
            selected: true,
            dragging: false,
          };
        });

        // Only edges fully inside the selection: a copied node must not
        // silently splice itself into the original's wiring.
        setEdges((eds) => [
          ...eds,
          ...eds
            .filter((e) => idMap.has(e.source) && idMap.has(e.target))
            .map((e) => {
              const src = idMap.get(e.source)!;
              const tgt = idMap.get(e.target)!;
              return {
                ...e,
                id: `xy-edge__${src}${e.sourceHandle ?? ""}-${tgt}`,
                source: src,
                target: tgt,
              };
            }),
        ]);

        setSelectedNodeId(copies.length === 1 ? copies[0].id : null);
        return [...nds.map((n) => ({ ...n, selected: false })), ...copies];
      });
    },
    [setNodes, setEdges, checkpoint]
  );

  // Cmd/Ctrl+D duplicates the selection. Prevented first, because the browser
  // binds that to "bookmark this page".
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "d")
        return;

      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;
      if (typing) return;

      event.preventDefault();
      duplicateNodes();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [duplicateNodes]);

  const saveFlow = useCallback(
    async (status?: FlowStatus) => {
      if (status === "published") {
        setPublishing(true);
      } else {
        setSaving(true);
      }

      try {
        const update: Database["public"]["Tables"]["flows"]["Update"] = {
          name: flowName,
          nodes: nodes as unknown as Json,
          edges: edges as unknown as Json,
        };

        if (status) {
          update.status = status;
          if (status === "published") {
            update.published_at = new Date().toISOString();
          }
        }

        // This canvas holds the whole graph in memory and writes it whole, so
        // a save made from a stale tab erases everything another editor did in
        // between. Matching on the updated_at this tab loaded makes the write
        // land only if nothing changed since. `updated_at` is stamped by a
        // database trigger, so it moves for every writer, not just this one.
        const { data: saved, error } = await supabase
          .from("flows")
          .update(update)
          .eq("id", flow.id)
          .eq("updated_at", baseUpdatedAt)
          .select("updated_at");

        if (error) {
          console.error("Failed to save flow:", error);
          setSaveError("Failed to save");
          setTimeout(() => setSaveError(null), 3000);
          return false;
        }

        if (!saved || saved.length === 0) {
          // No row matched: the flow moved on without this tab. Refusing is
          // the whole point, so surface it and stop rather than retrying.
          setConflict(true);
          return false;
        }

        setBaseUpdatedAt(saved[0].updated_at);
        if (status) setFlowStatus(status);
        setSaveError(null);
        setLastSaved(new Date());
        return true;
      } finally {
        setSaving(false);
        setPublishing(false);
      }
    },
    [flowName, nodes, edges, flow.id, supabase, baseUpdatedAt]
  );

  const handleSave = useCallback(() => saveFlow(), [saveFlow]);
  const handleDelete = useCallback(async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/flows/${flow.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        console.error("Failed to delete flow");
        setSaveError("Failed to delete");
        setTimeout(() => setSaveError(null), 3000);
        setDeleting(false);
        return;
      }
      router.push("/dashboard/flows");
    } catch (err) {
      console.error("Failed to delete flow:", err);
      setSaveError("Failed to delete");
      setTimeout(() => setSaveError(null), 3000);
      setDeleting(false);
    }
  }, [flow.id, router]);
  /**
   * Takes the flow out of circulation by moving it back to draft.
   *
   * Both trigger matchers require a published flow, so this stops new people
   * entering through a keyword or a comment, and stops the public reply under
   * the comment with them. Runs already in progress are left alone: someone
   * mid-conversation should get the rest of their answers, not silence.
   */
  const handlePause = useCallback(async () => {
    setPausing(true);
    try {
      const saved = await saveFlow("draft");
      if (saved) router.refresh();
    } finally {
      setPausing(false);
    }
  }, [saveFlow, router]);

  const handlePublish = useCallback(async (materialRepetidoConfirmado = false) => {
    setPublishing(true);
    setLinkProblem(null);
    try {
      // Publishing starts with a save, so a refused save must stop the
      // publish too. Carrying on would put this tab's stale graph live,
      // which is the exact accident the guard exists to prevent.
      const saved = await saveFlow();
      if (!saved) return;

      // Then call the publish API which increments version and saves snapshot
      const res = await fetch(`/api/v1/flows/${flow.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ materialRepetidoConfirmado }),
      });
      if (!res.ok) {
        const refused = await res.json().catch(() => null);
        if (refused?.materialComProblema) {
          setLinkProblem({ text: refused.error, canConfirm: refused.podeConfirmar === true });
          return;
        }
        console.error("Failed to publish flow");
        setSaveError("Failed to publish");
        setTimeout(() => setSaveError(null), 3000);
        return;
      }

      // Publishing writes the row again, which moves `updated_at`. Adopting
      // the value the server just wrote keeps this tab current; without it
      // the next save would be refused as stale and the only way out was a
      // reload, which is what made publishing an update impossible.
      const published = await res.json().catch(() => null);
      if (published?.updated_at) setBaseUpdatedAt(published.updated_at);
      if (published?.status) setFlowStatus(published.status as FlowStatus);

      setSaveError(null);
      setLastSaved(new Date());
      router.refresh();
    } finally {
      setPublishing(false);
    }
  }, [saveFlow, flow.id, router]);

  return (
    <div className="flex h-full flex-col">
      {conflict && (
        <div className="flex flex-wrap items-center gap-3 border-b border-amber-500/40 bg-amber-500/10 px-4 py-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
          <p className="flex-1 text-sm text-foreground">
            This flow changed after you opened this tab, so nothing was saved and
            the newer version is intact. Reloading picks it up and discards the
            edits you made here, so copy anything you want to keep first.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background"
          >
            Reload
          </button>
        </div>
      )}

      {linkProblem && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-red-500/40 bg-red-500/10 px-4 py-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
          <p className="flex-1 text-sm text-foreground">{linkProblem.text}</p>
          {linkProblem.canConfirm && (
            <button
              type="button"
              onClick={() => handlePublish(true)}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium"
            >
              É o mesmo material mesmo, publicar
            </button>
          )}
          <button
            type="button"
            onClick={() => setLinkProblem(null)}
            className="rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background"
          >
            Vou corrigir
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center justify-between border-b border-border bg-card px-4 py-2">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/dashboard/flows")}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <div className="h-5 w-px bg-border" />
          <input
            type="text"
            value={flowName}
            onChange={(e) => setFlowName(e.target.value)}
            className="w-auto max-w-[200px] border-none bg-transparent text-sm font-semibold outline-none focus:ring-0"
            style={{ width: `${Math.max(flowName.length, 8)}ch` }}
            placeholder="Flow name"
          />
          <span
            className={cn(
              "inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium",
              flowStatus === "published"
                ? "bg-emerald-100 text-emerald-800"
                : flowStatus === "archived"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-muted text-muted-foreground"
            )}
          >
            {flowStatus === "published"
              ? "live"
              : flowStatus === "draft"
                ? "paused"
                : flowStatus}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {saveError && (
            <span className="text-xs font-medium text-destructive">
              {saveError}
            </span>
          )}
          {!saveError && lastSaved && (
            <span className="text-xs text-muted-foreground">
              Saved {lastSaved.toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={undo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="inline-flex items-center rounded-lg border border-border bg-background px-2 py-1.5 text-sm transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="inline-flex items-center rounded-lg border border-border bg-background px-2 py-1.5 text-sm transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={autoArrange}
            title="Tidy up the layout"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Arrange
          </button>
          <button
            onClick={() => {
              setConversationOpen(!conversationOpen);
              if (!conversationOpen) {
                setTestPanelOpen(false);
                setVersionPanelOpen(false);
                setSelectedNodeId(null);
              }
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
              conversationOpen
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-background hover:bg-accent"
            )}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Read
          </button>
          <button
            onClick={() => {
              setTestPanelOpen(!testPanelOpen);
              if (!testPanelOpen) {
                setVersionPanelOpen(false);
                setSelectedNodeId(null);
              }
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
              testPanelOpen
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-background hover:bg-accent"
            )}
          >
            <Play className="h-3.5 w-3.5" />
            Test
          </button>
          <button
            onClick={() => {
              setVersionPanelOpen(!versionPanelOpen);
              if (!versionPanelOpen) {
                setTestPanelOpen(false);
                setSelectedNodeId(null);
              }
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
              versionPanelOpen
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-background hover:bg-accent"
            )}
          >
            <History className="h-3.5 w-3.5" />
            History
          </button>
          <button
            onClick={() => {
              const exportData = {
                name: flowName,
                description: flow.description || null,
                nodes,
                edges,
                version: flow.version || 1,
                exportedAt: new Date().toISOString(),
                source: "borrellichat",
              };
              const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `${flowName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.flow.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent transition-colors disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save
          </button>
          {flowStatus === "published" && (
            <button
              onClick={handlePause}
              disabled={pausing || publishing}
              title="Stops new people entering. Anyone mid-conversation still finishes."
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50"
            >
              {pausing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Pause className="h-3.5 w-3.5" />
              )}
              Pause
            </button>
          )}
          <button
            onClick={() => handlePublish()}
            disabled={publishing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {publishing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Rocket className="h-3.5 w-3.5" />
            )}
            Publish
          </button>
          <button
            onClick={() => setConfirmDelete(true)}
            disabled={deleting}
            className="rounded-lg p-2 text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 dark:hover:text-red-400"
            title="Delete flow"
          >
            {deleting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </button>
          <ConfirmDialog
            open={confirmDelete}
            title="Delete flow"
            message={`"${flowName}" and its triggers, versions, and run history will be permanently deleted. This cannot be undone.`}
            confirmLabel="Delete"
            destructive
            onConfirm={() => {
              setConfirmDelete(false);
              handleDelete();
            }}
            onCancel={() => setConfirmDelete(false)}
          />
        </div>
      </div>

      {/* Canvas area */}
      <div className="flex flex-1 overflow-hidden">
        <NodePalette />
        <div ref={reactFlowWrapper} className="flex-1">
          <ReactFlow
            nodes={nodesWithStats}
            edges={labelledEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onDrop={onDrop}
            onDragOver={onDragOver}
            onNodeClick={onNodeClick}
            onPaneClick={onPaneClick}
            nodeTypes={nodeTypes}
            fitView
            deleteKeyCode={["Backspace", "Delete"]}
            proOptions={{ hideAttribution: true }}
            className="bg-background"
          >
            <Background gap={16} size={1} className="!bg-background" />
            <Controls
              className="!border-border !bg-card !shadow-sm [&>button]:!border-border [&>button]:!bg-card [&>button]:!text-foreground [&>button:hover]:!bg-accent"
            />
            <MiniMap
              className="!border-border !bg-card"
              nodeColor={() => "var(--primary)"}
              maskColor="rgba(0, 0, 0, 0.1)"
            />
          </ReactFlow>
        </div>
        {selectedNode && !versionPanelOpen && !testPanelOpen && !conversationOpen && (
          <NodeConfigSidebar
            node={selectedNode}
            nodes={nodes}
            edges={edges}
            onChange={onNodeDataChange}
            onClose={closeSidebar}
            onDelete={deleteNode}
            onDuplicate={(nodeId) => duplicateNodes([nodeId])}
          />
        )}
        {conversationOpen && (
          <ConversationPanel
            nodes={nodes}
            edges={edges}
            onClose={() => setConversationOpen(false)}
            onHighlightNode={(nodeId) => {
              setConversationOpen(false);
              setSelectedNodeId(nodeId);
            }}
          />
        )}
        {versionPanelOpen && (
          <VersionHistoryPanel
            flowId={flow.id}
            currentVersion={flow.version}
            onClose={() => setVersionPanelOpen(false)}
            onRestore={() => router.refresh()}
          />
        )}
        {testPanelOpen && (
          <TestPanel
            nodes={nodes}
            edges={edges}
            onClose={() => setTestPanelOpen(false)}
            onHighlightNode={(nodeId) => {
              // Scroll to and highlight the node
              const node = nodes.find((n) => n.id === nodeId);
              if (node) setSelectedNodeId(nodeId);
            }}
          />
        )}
      </div>
    </div>
  );
}

export function FlowCanvas({ flow }: FlowCanvasProps) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner flow={flow} />
    </ReactFlowProvider>
  );
}
