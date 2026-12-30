"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import {
  Activity,
  ArrowLeft,
  Bot,
  Brain,
  CheckCircle2,
  Code2,
  Download,
  Play,
  PlugZap,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Workflow,
  Zap,
  AlertCircle,
} from "lucide-react";
import { saveWorkflowGraph } from "@/app/actions/workflows";
import { triggerWorkflowRun } from "@/app/actions/runs";
import type {
  WorkflowGraph,
  WorkflowNodeType,
} from "@/lib/workflow/schema";
import {
  sanitizeGraph,
  topologicalSort,
  CycleDetectedError,
} from "@/lib/workflow/validate-graph";
import {
  getActionsForProvider,
  getProvidersForNodeType,
} from "@/lib/workflow/catalog";
import { HelpTip } from "@/components/ui/help-tip";
import { StudioCustomNode, type StudioNodeData } from "./custom-node";

const nodeTypes = {
  studioNode: StudioCustomNode,
};

function toFlowNodes(graph: WorkflowGraph): Node[] {
  return graph.nodes.map((n) => ({
    id: n.id,
    type: "studioNode",
    position: n.position,
    data: {
      ...n.data,
      nodeType: n.type,
    } satisfies StudioNodeData,
  }));
}

function toFlowEdges(graph: WorkflowGraph): Edge[] {
  return graph.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    targetHandle: e.targetHandle,
    animated: true,
    style: { stroke: "#38bdf8", strokeWidth: 2 },
  }));
}

function toWorkflowGraph(nodes: Node[], edges: Edge[]): WorkflowGraph {
  return {
    nodes: nodes.map((n) => {
      const d = n.data as unknown as StudioNodeData;
      return {
        id: n.id,
        type: d.nodeType,
        position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
        data: {
          label: d.label,
          provider: d.provider || undefined,
          action: d.action || undefined,
          config: d.config ?? {},
          usePersonalVault: Boolean(d.usePersonalVault),
        },
      };
    }),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      ...(e.sourceHandle ? { sourceHandle: e.sourceHandle } : {}),
      ...(e.targetHandle ? { targetHandle: e.targetHandle } : {}),
    })),
  };
}

const NODE_PALETTE: {
  type: WorkflowNodeType;
  label: string;
  defaultTitle: string;
  provider: string;
  action: string;
  icon: typeof Zap;
}[] = [
  {
    type: "trigger",
    label: "Trigger",
    defaultTitle: "Manual / Webhook Trigger",
    provider: "webhook",
    action: "on_event",
    icon: Zap,
  },
  {
    type: "ai_agent",
    label: "AI Agent",
    defaultTitle: "AI Draft / Summarize",
    provider: "openai",
    action: "generate_text",
    icon: Bot,
  },
  {
    type: "human_approval",
    label: "Approval",
    defaultTitle: "Human Approval",
    provider: "videxpulse",
    action: "wait_for_approval",
    icon: ShieldCheck,
  },
  {
    type: "app_action",
    label: "App Action",
    defaultTitle: "External App Action",
    provider: "gmail",
    action: "send_email",
    icon: PlugZap,
  },
  {
    type: "custom_code",
    label: "Code",
    defaultTitle: "Custom TS Transform",
    provider: "e2b",
    action: "run_typescript",
    icon: Code2,
  },
];

type Props = {
  workflowId: string;
  initialName: string;
  initialGraph: WorkflowGraph;
  isDemo: boolean;
};

export function WorkflowCanvas({
  workflowId,
  initialName,
  initialGraph,
  isDemo,
}: Props) {
  const [name, setName] = useState(initialName);
  const [nodes, setNodes, onNodesChange] = useNodesState(toFlowNodes(initialGraph));
  const [edges, setEdges, onEdgesChange] = useEdgesState(toFlowEdges(initialGraph));
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );
  const [showAiPilot, setShowAiPilot] = useState(true);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiMode, setAiMode] = useState<"create" | "modify">("create");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            id: `e-${Date.now()}`,
            animated: true,
            style: { stroke: "#38bdf8", strokeWidth: 2 },
          },
          eds,
        ),
      );
    },
    [setEdges],
  );

  const addNode = (item: (typeof NODE_PALETTE)[number]) => {
    const id = `${item.type}-${Date.now().toString(36)}`;
    const offset = (nodes.length % 5) * 40;
    const newNode: Node = {
      id,
      type: "studioNode",
      position: { x: 160 + offset, y: 120 + offset },
      data: {
        label: item.defaultTitle,
        provider: item.provider,
        action: item.action,
        config: {},
        usePersonalVault: item.type === "ai_agent" || item.type === "human_approval",
        nodeType: item.type,
      } satisfies StudioNodeData,
    };
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(id);
    setStatus(null);
  };

  const updateSelectedData = (patch: Partial<StudioNodeData>) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((n) =>
        n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n,
      ),
    );
  };

  const updateSelectedConfig = (key: string, value: unknown) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((n) => {
        if (n.id !== selectedNodeId) return n;
        const d = n.data as unknown as StudioNodeData;
        return {
          ...n,
          data: {
            ...d,
            config: {
              ...(d.config ?? {}),
              [key]: value,
            },
          },
        };
      }),
    );
  };

  const deleteSelectedNode = () => {
    if (!selectedNodeId) return;
    setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId));
    setEdges((eds) =>
      eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId),
    );
    setSelectedNodeId(null);
  };

  const handleSave = async () => {
    setStatus(null);
    const graph = sanitizeGraph(toWorkflowGraph(nodes, edges));

    try {
      topologicalSort(graph);
    } catch (err) {
      setStatus({
        kind: "error",
        text: err instanceof CycleDetectedError ? err.message : "Invalid graph.",
      });
      return;
    }

    if (isDemo) {
      setStatus({
        kind: "ok",
        text: `Demo validated (${graph.nodes.length} nodes, DAG OK). Sign in to persist to PostgreSQL.`,
      });
      return;
    }

    setSaving(true);
    try {
      const res = await saveWorkflowGraph({ id: workflowId, name, graph });
      if (res.ok) {
        setStatus({ kind: "ok", text: "Saved to PostgreSQL." });
      } else {
        setStatus({ kind: "error", text: res.error });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRun = async () => {
    if (isDemo) {
      setStatus({
        kind: "error",
        text: "Sign in and save this workflow first to execute via Inngest.",
      });
      return;
    }

    setRunning(true);
    setStatus(null);
    try {
      const res = await triggerWorkflowRun({ workflowId });
      if (!res.ok) {
        setStatus({ kind: "error", text: res.error });
        return;
      }
      setStatus({
        kind: "ok",
        text: res.dispatched
          ? `Run ${res.runId.slice(0, 8)} queued via Inngest. Check Runs.`
          : `Run ${res.runId.slice(0, 8)} recorded (set INNGEST_EVENT_KEY to dispatch).`,
      });
    } finally {
      setRunning(false);
    }
  };

  const handleAiGenerate = async () => {
    const prompt = aiPrompt.trim();
    if (prompt.length < 3) {
      setAiError("Describe what you want the workflow to do (at least 3 characters).");
      return;
    }

    setAiLoading(true);
    setAiError(null);
    setAiSummary(null);

    try {
      const currentGraph = sanitizeGraph(toWorkflowGraph(nodes, edges));
      const res = await fetch("/api/ai-pilot/graph", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          mode: aiMode,
          currentGraph: aiMode === "modify" ? currentGraph : undefined,
          workflowName: name,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        workflowName?: string;
        summary?: string;
        provider?: string;
        model?: string;
        missingConnections?: string[];
        graph?: WorkflowGraph;
      };

      if (!res.ok || !data.graph) {
        setAiError(data.error ?? "AI-Pilot could not generate a graph.");
        return;
      }

      setNodes(toFlowNodes(data.graph));
      setEdges(toFlowEdges(data.graph));
      if (data.workflowName && aiMode === "create") {
        setName(data.workflowName);
      }
      setSelectedNodeId(null);

      const missingNote =
        data.missingConnections && data.missingConnections.length > 0
          ? ` Connect: ${data.missingConnections.join(", ")}.`
          : "";
      setAiSummary(
        `${data.summary ?? "Graph updated."}${missingNote}${
          data.provider ? ` (${data.provider} · ${data.model})` : ""
        }`,
      );
      setStatus({
        kind: "ok",
        text: "AI-Pilot updated your canvas. Click Validate & Save to persist.",
      });
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : "Network error calling AI-Pilot.",
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportJson = () => {
    const graph = sanitizeGraph(toWorkflowGraph(nodes, edges));
    const blob = new Blob([JSON.stringify(graph, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name.toLowerCase().replace(/\s+/g, "-") || "workflow"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedData = selectedNode?.data as unknown as StudioNodeData | undefined;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0a0d14] overflow-hidden">
      {/* Top Toolbar */}
      <header className="h-14 border-b border-[#222b3d] bg-[#111622] px-4 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={isDemo ? "/" : "/workflows"}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1c2436] transition"
            title="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="h-7 w-7 rounded-md bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center shrink-0">
            <Workflow className="h-4 w-4 text-slate-950" />
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="bg-transparent text-sm font-semibold text-white focus:outline-none border-b border-transparent focus:border-cyan-400 px-1 truncate max-w-[240px]"
          />
          {isDemo && (
            <span className="text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Demo Mode
            </span>
          )}
        </div>

        {/* Add Node Palette */}
        <div className="hidden lg:flex items-center gap-1.5">
          {NODE_PALETTE.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => addNode(item)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-[#0a0d14] hover:bg-[#1c2436] border border-[#222b3d] px-2.5 py-1.5 rounded-md transition"
              >
                <Icon className="h-3.5 w-3.5 text-cyan-400" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAiPilot((v) => !v)}
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md border transition ${
              showAiPilot
                ? "bg-indigo-500/20 text-indigo-200 border-indigo-500/40"
                : "bg-[#0a0d14] text-slate-300 border-[#222b3d] hover:bg-[#1c2436]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI-Pilot
          </button>

          {!isDemo && (
            <Link
              href={`/workflows/${workflowId}/runs`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 bg-[#0a0d14] hover:bg-[#1c2436] border border-[#222b3d] px-2.5 py-1.5 rounded-md transition"
              title="View Run History"
            >
              <Activity className="h-3.5 w-3.5" />
              Runs
            </Link>
          )}

          <button
            type="button"
            onClick={handleRun}
            disabled={running}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-3 py-1.5 rounded-md transition"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? "Running..." : "Run"}
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 bg-[#0a0d14] hover:bg-[#1c2436] border border-[#222b3d] px-2.5 py-1.5 rounded-md transition"
            title="Export WorkflowGraph JSON"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 px-3.5 py-1.5 rounded-md transition"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Validate & Save"}
          </button>
        </div>
      </header>

      {/* Main Studio Area */}
      <div className="flex-1 flex min-h-0">
        {/* React Flow Canvas */}
        <div className="flex-1 relative">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            fitView
            className="bg-[#0a0d14]"
          >
            <Background color="#1e293b" gap={20} size={1.2} />
            <Controls />
            <MiniMap nodeColor="#38bdf8" maskColor="rgba(10, 13, 20, 0.75)" />
          </ReactFlow>

          {/* Status Toast */}
          {status && (
            <div
              className={`absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 text-xs font-medium px-3.5 py-2 rounded-lg border shadow-xl ${
                status.kind === "ok"
                  ? "bg-emerald-950/90 border-emerald-500/40 text-emerald-200"
                  : "bg-rose-950/90 border-rose-500/40 text-rose-200"
              }`}
            >
              {status.kind === "ok" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-400" />
              )}
              {status.text}
            </div>
          )}
        </div>

        {/* Right Sidebar: Inspector OR AI-Pilot Preview */}
        {(selectedData || showAiPilot) && (
          <aside className="w-80 border-l border-[#222b3d] bg-[#111622] flex flex-col shrink-0 overflow-y-auto">
            {selectedData && (
              <div className="p-4 border-b border-[#222b3d] space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                    Node Inspector
                  </h2>
                  <button
                    type="button"
                    onClick={deleteSelectedNode}
                    className="p-1 rounded text-rose-400 hover:bg-rose-500/15 transition"
                    title="Delete node"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] text-slate-400">Label</label>
                    <HelpTip text="Friendly name displayed on the node card in your canvas." />
                  </div>
                  <input
                    value={selectedData.label}
                    onChange={(e) => updateSelectedData({ label: e.target.value })}
                    className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                {(() => {
                  const providerOptions = getProvidersForNodeType(selectedData.nodeType);
                  const currentProvider = (selectedData.provider ?? "").toLowerCase();
                  const isKnownProvider = providerOptions.some(
                    (p) => p.value === currentProvider,
                  );
                  const selectedProviderObj = providerOptions.find(
                    (p) => p.value === currentProvider,
                  );
                  const actionOptions = getActionsForProvider(
                    selectedData.nodeType,
                    currentProvider,
                  );
                  const currentAction = selectedData.action ?? "";
                  const isKnownAction = actionOptions.some(
                    (a) => a.value === currentAction,
                  );
                  const selectedActionObj = actionOptions.find(
                    (a) => a.value === currentAction,
                  );

                  return (
                    <div className="space-y-2.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-slate-400">
                            Provider
                          </label>
                          <HelpTip text="Which app, service, or AI backend this node connects to (e.g., Firebase, Gmail, OpenRouter, Ollama, or built-in VidexPulse Tools)." />
                        </div>
                        <select
                          value={isKnownProvider ? currentProvider : "__custom__"}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === "__custom__") {
                              updateSelectedData({ provider: "" });
                              return;
                            }
                            const nextActions = getActionsForProvider(
                              selectedData.nodeType,
                              val,
                            );
                            updateSelectedData({
                              provider: val,
                              action: nextActions[0]?.value ?? "",
                            });
                          }}
                          className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                        >
                          {providerOptions.map((p) => (
                            <option key={p.value} value={p.value}>
                              {p.label}
                            </option>
                          ))}
                          <option value="__custom__">Custom provider...</option>
                        </select>
                        {!isKnownProvider && (
                          <input
                            value={selectedData.provider ?? ""}
                            onChange={(e) =>
                              updateSelectedData({ provider: e.target.value })
                            }
                            placeholder="Type custom provider (e.g. groq)"
                            className="mt-1.5 w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-cyan-400"
                          />
                        )}
                        {selectedProviderObj?.description && (
                          <p className="mt-1 text-[10px] text-slate-500">
                            {selectedProviderObj.description}
                          </p>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-slate-400">
                            Action
                          </label>
                          <HelpTip text="The exact operation this node performs on the selected provider (automatically updates when you change Provider)." />
                        </div>
                        {actionOptions.length > 0 ? (
                          <>
                            <select
                              value={isKnownAction ? currentAction : "__custom__"}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateSelectedData({
                                  action: val === "__custom__" ? "" : val,
                                });
                              }}
                              className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                            >
                              {actionOptions.map((a) => (
                                <option key={a.value} value={a.value}>
                                  {a.label}
                                </option>
                              ))}
                              <option value="__custom__">Custom action...</option>
                            </select>
                            {!isKnownAction && (
                              <input
                                value={selectedData.action ?? ""}
                                onChange={(e) =>
                                  updateSelectedData({ action: e.target.value })
                                }
                                placeholder="Type custom action name"
                                className="mt-1.5 w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-cyan-400"
                              />
                            )}
                            {selectedActionObj?.description && (
                              <p className="mt-1 text-[10px] text-slate-500">
                                {selectedActionObj.description}
                              </p>
                            )}
                          </>
                        ) : (
                          <input
                            value={selectedData.action ?? ""}
                            onChange={(e) =>
                              updateSelectedData({ action: e.target.value })
                            }
                            placeholder="Type action name"
                            className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                          />
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#222b3d] bg-[#0a0d14] px-3 py-2">
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <Brain className="h-3.5 w-3.5 text-cyan-400" />
                    Use Personal Twin Vault
                    <input
                      type="checkbox"
                      checked={Boolean(selectedData.usePersonalVault)}
                      onChange={(e) =>
                        updateSelectedData({ usePersonalVault: e.target.checked })
                      }
                      className="accent-cyan-400 ml-1"
                    />
                  </label>
                  <HelpTip text="When enabled, injects your private style rules, preferences, and learned edit history from PostgreSQL (pgvector) into this AI step." />
                </div>

                {/* Context-aware Parameters (n8n-style Node Config) */}
                {(() => {
                  const providerLower = (selectedData.provider ?? "").toLowerCase();
                  const cfg = selectedData.config ?? {};

                  if (
                    providerLower === "firebase" ||
                    providerLower === "http" ||
                    providerLower === "webhook"
                  ) {
                    const headersObj =
                      typeof cfg.headers === "object" && cfg.headers
                        ? (cfg.headers as Record<string, string>)
                        : {};
                    return (
                      <div className="space-y-2.5 pt-2 border-t border-[#222b3d]">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-cyan-300">
                          {providerLower === "firebase"
                            ? "Firebase REST Config"
                            : "HTTP / API Config"}
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-slate-400">
                              Endpoint URL
                            </label>
                            <HelpTip text="Full REST URL to call. For Firestore use: https://firestore.googleapis.com/v1/projects/PROJECT/databases/(default)/documents/COLLECTION" />
                          </div>
                          <input
                            value={typeof cfg.url === "string" ? cfg.url : ""}
                            onChange={(e) =>
                              updateSelectedConfig("url", e.target.value)
                            }
                            placeholder={
                              providerLower === "firebase"
                                ? "https://firestore.googleapis.com/v1/projects/PROJECT/databases/(default)/documents/COLLECTION"
                                : "https://api.example.com/endpoint"
                            }
                            className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-cyan-400"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-slate-400">
                              Method
                            </label>
                            <HelpTip text="HTTP verb: GET reads data, POST creates, PATCH updates fields, PUT replaces, DELETE removes." />
                          </div>
                          <select
                            value={
                              typeof cfg.method === "string" ? cfg.method : "POST"
                            }
                            onChange={(e) =>
                              updateSelectedConfig("method", e.target.value)
                            }
                            className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                          >
                            <option value="GET">GET</option>
                            <option value="POST">POST</option>
                            <option value="PATCH">PATCH</option>
                            <option value="PUT">PUT</option>
                            <option value="DELETE">DELETE</option>
                          </select>
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-slate-400">
                              Authorization Header (optional)
                            </label>
                            <HelpTip text="Optional auth header such as 'Bearer YOUR_TOKEN' if the endpoint or Firestore rules require authentication." />
                          </div>
                          <input
                            value={headersObj.Authorization ?? ""}
                            onChange={(e) =>
                              updateSelectedConfig("headers", {
                                ...headersObj,
                                ...(e.target.value
                                  ? { Authorization: e.target.value }
                                  : {}),
                              })
                            }
                            placeholder="Bearer YOUR_TOKEN"
                            className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-cyan-400"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-slate-400">
                              JSON Body (optional)
                            </label>
                            <HelpTip text="JSON payload sent with POST/PATCH/PUT requests. Leave empty to forward upstream node outputs automatically." />
                          </div>
                          <textarea
                            rows={3}
                            value={
                              cfg.body !== undefined
                                ? typeof cfg.body === "string"
                                  ? cfg.body
                                  : JSON.stringify(cfg.body, null, 2)
                                : ""
                            }
                            onChange={(e) => {
                              try {
                                updateSelectedConfig("body", JSON.parse(e.target.value));
                              } catch {
                                updateSelectedConfig("body", e.target.value);
                              }
                            }}
                            placeholder='{"fields": {"status": {"stringValue": "new"}}}'
                            className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] p-2 text-[11px] font-mono text-white focus:outline-none focus:border-cyan-400"
                          />
                        </div>
                      </div>
                    );
                  }

                  if (selectedData.nodeType === "ai_agent") {
                    return (
                      <div className="space-y-2.5 pt-2 border-t border-[#222b3d]">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
                          AI Agent Config
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-slate-400">
                              Instructions
                            </label>
                            <HelpTip text="Tell the AI model exactly what to do with the incoming data (e.g., summarize in 2 bullets, extract fields, or draft a reply)." />
                          </div>
                          <textarea
                            rows={3}
                            value={
                              typeof cfg.instructions === "string"
                                ? cfg.instructions
                                : ""
                            }
                            onChange={(e) =>
                              updateSelectedConfig("instructions", e.target.value)
                            }
                            placeholder="What should the AI do with upstream data?"
                            className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] p-2 text-xs text-white focus:outline-none focus:border-indigo-400"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] text-slate-400">
                                Output Key
                              </label>
                              <HelpTip text="Field name storing this AI step's result (e.g., 'draft' or 'summary') for downstream nodes and Human Approval." />
                            </div>
                            <input
                              value={
                                typeof cfg.outputKey === "string"
                                  ? cfg.outputKey
                                  : "draft"
                              }
                              onChange={(e) =>
                                updateSelectedConfig("outputKey", e.target.value)
                              }
                              className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-indigo-400"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] text-slate-400">
                                Model (opt.)
                              </label>
                              <HelpTip text="Optional model override for this node only (e.g., gpt-4o-mini, llama3.2, or openai/gpt-4o-mini). Leave blank to use AI_MODEL env var." />
                            </div>
                            <input
                              value={
                                typeof cfg.model === "string" ? cfg.model : ""
                              }
                              onChange={(e) =>
                                updateSelectedConfig("model", e.target.value)
                              }
                              placeholder="gpt-4o-mini"
                              className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-indigo-400"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  }

                  if (providerLower === "videxpulse" && selectedData.nodeType === "app_action") {
                    return (
                      <div className="space-y-2.5 pt-2 border-t border-[#222b3d]">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                          Built-In Tool Config
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Tool Action
                          </label>
                          <select
                            value={selectedData.action ?? "ocr_extract_bill"}
                            onChange={(e) =>
                              updateSelectedData({ action: e.target.value })
                            }
                            className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                          >
                            <option value="ocr_extract_bill">ocr_extract_bill</option>
                            <option value="vision_extract">vision_extract</option>
                            <option value="detect_spam">detect_spam</option>
                            <option value="rewrite_text">rewrite_text</option>
                            <option value="export_csv">export_csv</option>
                          </select>
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-slate-400">
                              Goal / Prompt (optional)
                            </label>
                            <HelpTip text="Optional custom instruction for vision_extract (what objects/fields to find) or rewrite_text (desired tone/format)." />
                          </div>
                          <input
                            value={
                              typeof cfg.goal === "string"
                                ? cfg.goal
                                : typeof cfg.prompt === "string"
                                  ? cfg.prompt
                                  : ""
                            }
                            onChange={(e) =>
                              updateSelectedConfig(
                                selectedData.action === "vision_extract"
                                  ? "prompt"
                                  : "goal",
                                e.target.value,
                              )
                            }
                            placeholder="Fix grammar / extract invoice fields..."
                            className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-emerald-400"
                          />
                        </div>
                      </div>
                    );
                  }

                  return null;
                })()}
              </div>
            )}

            {showAiPilot && (
              <div className="p-4 flex-1 flex flex-col">
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="h-4 w-4 text-indigo-400" />
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-200">
                    AI-Pilot Sidebar
                  </h2>
                  <span className="ml-auto inline-flex items-center gap-1.5">
                    <HelpTip text="Describe a workflow in plain English and AI-Pilot builds or updates the visual graph automatically using your configured AI provider." />
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Live
                    </span>
                  </span>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed mb-3">
                  Describe your automation in plain English. Works with{" "}
                  <strong className="text-slate-200">OpenAI</strong>,{" "}
                  <strong className="text-slate-200">OpenRouter</strong>,{" "}
                  <strong className="text-slate-200">Ollama</strong>, or any custom provider.
                </p>

                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0a0d14] p-1 mb-3">
                  <button
                    type="button"
                    onClick={() => setAiMode("create")}
                    className={`py-1 text-[11px] font-medium rounded-md transition ${
                      aiMode === "create"
                        ? "bg-indigo-500/30 text-indigo-200"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Create New
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiMode("modify")}
                    className={`py-1 text-[11px] font-medium rounded-md transition ${
                      aiMode === "modify"
                        ? "bg-indigo-500/30 text-indigo-200"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Modify Canvas
                  </button>
                </div>

                {aiSummary && (
                  <div className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-2.5 text-[11px] text-emerald-200">
                    {aiSummary}
                  </div>
                )}

                {aiError && (
                  <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-950/30 p-2.5 text-[11px] text-rose-200">
                    {aiError}
                  </div>
                )}

                <div className="mt-auto space-y-2">
                  <textarea
                    rows={4}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="e.g., Extract bill amount with OCR, pause for my approval, save to Firebase, and email me a summary..."
                    className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] p-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400 resize-none"
                  />
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={handleAiGenerate}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white text-xs font-medium py-2 transition"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {aiLoading ? "Generating Graph..." : "Generate Graph"}
                  </button>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
