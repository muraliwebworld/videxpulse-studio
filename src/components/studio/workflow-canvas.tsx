"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  addEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Bot,
  Brain,
  CheckCircle2,
  Code2,
  Download,
  Play,
  PlugZap,
  Plus,
  Save,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Workflow,
  X,
  Zap,
} from "lucide-react";
import {
  createWorkflow,
  deleteWorkflow,
  saveWorkflowGraph,
} from "@/app/actions/workflows";
import { enableWorkflowSharing } from "@/app/actions/share";
import { triggerWorkflowRun } from "@/app/actions/runs";
import type { WorkflowGraph, WorkflowNodeType } from "@/lib/workflow/schema";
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
import { ConfirmModal } from "@/components/ui/confirm-modal";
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
    label: e.label,
    data: e.condition ? { condition: e.condition } : undefined,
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
    edges: edges.map((e) => {
      const cond = (e.data as { condition?: WorkflowGraph["edges"][number]["condition"] } | undefined)?.condition;
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        ...(e.sourceHandle ? { sourceHandle: e.sourceHandle } : {}),
        ...(e.targetHandle ? { targetHandle: e.targetHandle } : {}),
        ...(typeof e.label === "string" && e.label ? { label: e.label } : {}),
        ...(cond ? { condition: cond } : {}),
      };
    }),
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
    defaultTitle: "Start Workflow",
    provider: "manual",
    action: "on_manual",
    icon: Zap,
  },
  {
    type: "ai_agent",
    label: "AI Agent",
    defaultTitle: "AI Draft / Summarize",
    provider: "ollama",
    action: "generate_draft",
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
    defaultTitle: "Built-in Tool / API",
    provider: "videxpulse",
    action: "ocr_extract_bill",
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
  initialDescription?: string;
  initialGraph: WorkflowGraph;
  isDemo: boolean;
};

type PendingConfirm =
  | null
  | { kind: "save_workflow" }
  | { kind: "delete_workflow" }
  | { kind: "delete_node" }
  | { kind: "save_node" };

function wrapNodesIntoRows(nodes: Node[], cols = 3): Node[] {
  return nodes.map((node, idx) => ({
    ...node,
    position: {
      x: 40 + (idx % cols) * 275,
      y: 60 + Math.floor(idx / cols) * 160,
    },
  }));
}

function WorkflowCanvasInner({
  workflowId,
  initialName,
  initialDescription = "",
  initialGraph,
  isDemo,
}: Props) {
  const router = useRouter();
  const { fitView } = useReactFlow();
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const [name, setName] = useState(initialName);
  const [nodes, setNodes, onNodesChange] = useNodesState(
    wrapNodesIntoRows(toFlowNodes(initialGraph)),
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState(toFlowEdges(initialGraph));
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [nodeDirty, setNodeDirty] = useState(false);
  const [showAddPicker, setShowAddPicker] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [creatingNew, setCreatingNew] = useState(false);
  const [running, setRunning] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null);

  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );
  const [showAiPilot, setShowAiPilot] = useState(true);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiProgress, setAiProgress] = useState(0);
  const [aiElapsed, setAiElapsed] = useState(0);
  const [aiStage, setAiStage] = useState("Thinking...");
  const [aiSummary, setAiSummary] = useState<string | null>(
    initialDescription.trim() || null,
  );
  const [aiError, setAiError] = useState<string | null>(null);

  // Realistic elapsed-time progress bar (CPU Ollama models often take 30-75s)
  useEffect(() => {
    if (!aiLoading) {
      setAiProgress(0);
      setAiElapsed(0);
      return;
    }
    const started = Date.now();
    setAiProgress(8);
    setAiElapsed(0);
    setAiStage("Sending requirement to AI-Pilot...");
    const timer = setInterval(() => {
      const secs = Math.floor((Date.now() - started) / 1000);
      setAiElapsed(secs);
      // Smooth asymptotic curve that reaches ~80% around 45s and ~92% around 90s
      const pct = Math.min(94, Math.round(8 + 87 * (1 - Math.exp(-secs / 32))));
      setAiProgress(pct);
      if (secs < 6) {
        setAiStage("Loading model & analyzing your prompt...");
      } else if (secs < 25) {
        setAiStage("Generating workflow nodes & connections...");
      } else if (secs < 55) {
        setAiStage("Still generating on local AI model...");
      } else {
        setAiStage("Finishing JSON output & validating DAG...");
      }
    }, 500);
    return () => clearInterval(timer);
  }, [aiLoading]);

  // Refit viewport using ResizeObserver so opening/closing sidebars NEVER clips nodes or over-zooms
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el || nodes.length === 0) return;

    const refit = () => {
      requestAnimationFrame(() => {
        fitView({ padding: 0.16, maxZoom: 0.85, duration: 220 });
      });
    };

    const t = setTimeout(refit, 120);
    const observer = new ResizeObserver(() => {
      setTimeout(refit, 60);
    });
    observer.observe(el);

    return () => {
      clearTimeout(t);
      observer.disconnect();
    };
  }, [nodes.length, selectedNodeId, showAiPilot, fitView]);

  const isEmpty = nodes.length === 0;
  const aiMode: "create" | "modify" = isEmpty ? "create" : "modify";

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );
  const selectedData = selectedNode?.data as unknown as StudioNodeData | undefined;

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
    const x = isEmpty ? 180 : 160 + (nodes.length % 5) * 60;
    const y = isEmpty ? 180 : 140 + (nodes.length % 5) * 40;
    const newNode: Node = {
      id,
      type: "studioNode",
      position: { x, y },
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
    setShowAddPicker(false);
    setNodeDirty(false);
    setStatus(null);
  };

  const updateSelectedData = (patch: Partial<StudioNodeData>) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((n) =>
        n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n,
      ),
    );
    setNodeDirty(true);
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
    setNodeDirty(true);
  };

  const executeDeleteSelectedNode = () => {
    if (!selectedNodeId) return;
    setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId));
    setEdges((eds) =>
      eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId),
    );
    setSelectedNodeId(null);
    setNodeDirty(false);
    setPendingConfirm(null);
    setStatus({ kind: "ok", text: "Node removed. Click Validate & Save to persist." });
  };

  const executeSaveWorkflow = async () => {
    setStatus(null);
    const graph = sanitizeGraph(toWorkflowGraph(nodes, edges));

    try {
      topologicalSort(graph);
    } catch (err) {
      setPendingConfirm(null);
      setStatus({
        kind: "error",
        text: err instanceof CycleDetectedError ? err.message : "Invalid graph.",
      });
      return;
    }

    if (isDemo) {
      setPendingConfirm(null);
      setNodeDirty(false);
      setStatus({
        kind: "ok",
        text: `Demo validated (${graph.nodes.length} nodes, DAG OK). Sign in to persist to PostgreSQL.`,
      });
      return;
    }

    setSaving(true);
    try {
      const res = await saveWorkflowGraph({
        id: workflowId,
        name,
        description: aiSummary ?? undefined,
        graph,
      });
      setPendingConfirm(null);
      if (res.ok) {
        setNodeDirty(false);
        setStatus({ kind: "ok", text: "Saved to PostgreSQL." });
        router.refresh();
      } else {
        setStatus({ kind: "error", text: res.error });
      }
    } catch (err) {
      setPendingConfirm(null);
      const raw = err instanceof Error ? err.message : "Failed to save workflow.";
      const message = raw.includes("was not found on the server")
        ? "A new version was deployed — please refresh this page (Cmd+Shift+R) and click Save again."
        : raw;
      setStatus({ kind: "error", text: message });
    } finally {
      setSaving(false);
    }
  };

  const executeDeleteWorkflow = async () => {
    if (isDemo) {
      setPendingConfirm(null);
      router.push("/");
      return;
    }
    setDeleting(true);
    try {
      await deleteWorkflow(workflowId);
      setPendingConfirm(null);
      router.push("/workflows");
      router.refresh();
    } catch (err) {
      setPendingConfirm(null);
      setStatus({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to delete workflow.",
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleNewWorkflow = async () => {
    if (isDemo) {
      router.push("/sign-in");
      return;
    }
    setCreatingNew(true);
    try {
      const wf = await createWorkflow({ name: "Untitled Workflow" });
      router.push(`/studio/${wf.id}`);
    } finally {
      setCreatingNew(false);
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

      setNodes(wrapNodesIntoRows(toFlowNodes(data.graph)));
      setEdges(toFlowEdges(data.graph));
      setAiProgress(100);
      if (data.workflowName && aiMode === "create") {
        setName(data.workflowName);
      }
      setSelectedNodeId(null);
      setNodeDirty(false);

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

  const handleShare = async () => {
    if (isDemo) {
      setStatus({ kind: "error", text: "Sign in and save this workflow to generate a Fork & Adapt link." });
      return;
    }
    setSharing(true);
    setStatus(null);
    try {
      const res = await enableWorkflowSharing(workflowId);
      if (!res.ok) {
        setStatus({ kind: "error", text: res.error });
        return;
      }
      const shareUrl = `${window.location.origin}/fork/${res.slug}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        setStatus({ kind: "ok", text: `Fork & Adapt link copied: /fork/${res.slug}` });
      } catch {
        setStatus({ kind: "ok", text: `Share URL ready: ${shareUrl}` });
      }
    } finally {
      setSharing(false);
    }
  };

  const handleGenerateCode = async () => {
    if (!selectedData) return;
    const intent = typeof selectedData.config.intent === "string" ? selectedData.config.intent.trim() : "";
    if (intent.length < 5) {
      setStatus({ kind: "error", text: "Describe what the TypeScript function should do first." });
      return;
    }
    setGeneratingCode(true);
    setStatus(null);
    try {
      const res = await fetch("/api/code-node/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent }),
      });
      const data = (await res.json()) as { code?: string; error?: string };
      if (!res.ok || !data.code) {
        setStatus({ kind: "error", text: data.error ?? "Could not generate code." });
        return;
      }
      updateSelectedConfig("code", data.code);
      setStatus({ kind: "ok", text: "TypeScript function generated. Review & click Save Node Changes." });
    } finally {
      setGeneratingCode(false);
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

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0a0d14] overflow-hidden">
      {/* Top Toolbar */}
      <header className="h-14 border-b border-[#222b3d] bg-[#111622] px-4 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href={isDemo ? "/" : "/workflows"}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1c2436] transition"
            title="Back to Workflows"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="h-7 w-7 rounded-md bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center shrink-0">
            <Workflow className="h-4 w-4 text-slate-950" />
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="bg-transparent text-sm font-semibold text-white focus:outline-none border-b border-transparent focus:border-cyan-400 px-1 truncate max-w-[180px]"
          />
          <button
            type="button"
            onClick={handleNewWorkflow}
            disabled={creatingNew}
            className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 px-2.5 py-1 rounded-md transition"
            title="Create a new empty workflow"
          >
            <Plus className="h-3.5 w-3.5" />
            New Workflow
          </button>
          {isDemo && (
            <span className="text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Demo
            </span>
          )}
        </div>

        {/* Add Node Palette */}
        <div className="hidden xl:flex items-center gap-1.5">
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
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md border transition ${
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
            disabled={running || isEmpty}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-1.5 rounded-md transition"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? "Running..." : "Run"}
          </button>

          {!isDemo && (
            <button
              type="button"
              onClick={handleShare}
              disabled={sharing}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 bg-[#0a0d14] hover:bg-cyan-500/15 border border-cyan-500/30 px-2.5 py-1.5 rounded-md transition"
              title="Copy Fork & Adapt share link"
            >
              <Share2 className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 bg-[#0a0d14] hover:bg-[#1c2436] border border-[#222b3d] px-2.5 py-1.5 rounded-md transition"
            title="Export WorkflowGraph JSON"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          {!isDemo && (
            <button
              type="button"
              onClick={() => setPendingConfirm({ kind: "delete_workflow" })}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-300 bg-[#0a0d14] hover:bg-rose-500/15 border border-rose-500/30 px-2.5 py-1.5 rounded-md transition"
              title="Delete workflow"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setPendingConfirm({ kind: "save_workflow" })}
            disabled={saving}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 px-3.5 py-1.5 rounded-md transition"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Validate & Save"}
          </button>
        </div>
      </header>

      {/* Main Studio Area: Canvas | Node Inspector Sidebar | AI-Pilot Sidebar */}
      <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
        {/* React Flow Canvas (min-w-0 prevents flex overflow behind sidebars) */}
        <div
          ref={canvasWrapRef}
          className="flex-1 relative min-w-0 overflow-hidden"
        >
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
            fitViewOptions={{ padding: 0.16, maxZoom: 0.85 }}
            minZoom={0.3}
            maxZoom={1.5}
            className="bg-[#0a0d14]"
          >
            <Background color="#1e293b" gap={20} size={1.2} />
            <Controls />
          </ReactFlow>

          {/* Empty Canvas State: Centered "+ Add node" card */}
          {isEmpty && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
              <div className="pointer-events-auto flex flex-col items-center gap-4">
                {!showAddPicker ? (
                  <button
                    type="button"
                    onClick={() => setShowAddPicker(true)}
                    className="group w-60 h-32 rounded-2xl border-2 border-dashed border-[#334155] hover:border-cyan-400 bg-[#111622]/90 flex flex-col items-center justify-center gap-2 transition shadow-xl"
                  >
                    <div className="h-10 w-10 rounded-full bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center group-hover:scale-105 transition">
                      <Plus className="h-5 w-5 text-cyan-300" />
                    </div>
                    <span className="text-sm font-medium text-slate-200 group-hover:text-white">
                      Add node
                    </span>
                    <span className="text-[11px] text-slate-500">
                      or describe it in AI-Pilot →
                    </span>
                  </button>
                ) : (
                  <div className="rounded-2xl border border-[#2c384f] bg-[#111622] p-5 shadow-2xl w-80 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-200">
                        Choose your first node
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAddPicker(false)}
                        className="p-1 rounded text-slate-400 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {NODE_PALETTE.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.type}
                            type="button"
                            onClick={() => addNode(item)}
                            className="flex items-center gap-3 rounded-lg border border-[#222b3d] bg-[#0a0d14] hover:border-cyan-400/60 px-3 py-2.5 text-left transition"
                          >
                            <Icon className="h-4 w-4 text-cyan-400 shrink-0" />
                            <div>
                              <div className="text-xs font-medium text-white">
                                {item.label}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {item.defaultTitle}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* AI-Pilot Progress Bar Overlay */}
          {aiLoading && (
            <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0a0d14]/70 backdrop-blur-[2px]">
              <div className="w-80 rounded-2xl border border-indigo-500/40 bg-[#111622] p-5 shadow-2xl space-y-3">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="inline-flex items-center gap-2 text-indigo-200">
                    <Sparkles className="h-4 w-4 text-cyan-400 animate-pulse" />
                    AI-Pilot is building your graph
                  </span>
                  <span className="text-cyan-300 font-mono">{aiProgress}%</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[#0a0d14] overflow-hidden border border-[#222b3d]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 transition-all duration-500 ease-out"
                    style={{ width: `${aiProgress}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{aiStage}</span>
                  <span className="font-mono text-slate-300">{aiElapsed}s</span>
                </div>
              </div>
            </div>
          )}

          {/* Status Toast */}
          {status && (
            <div
              className={`absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 text-xs font-medium px-3.5 py-2 rounded-lg border shadow-xl z-20 ${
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

        {/* Separate Sidebar 1: Node Inspector (BEFORE AI-Pilot Sidebar) */}
        {selectedData && (
          <aside className="w-72 border-l border-[#222b3d] bg-[#0f141f] flex flex-col shrink-0 overflow-y-auto">
            <div className="p-4 border-b border-[#222b3d] flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-200">
                Node Inspector
              </h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPendingConfirm({ kind: "delete_node" })}
                  className="p-1 rounded text-rose-400 hover:bg-rose-500/15 transition"
                  title="Delete node"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#1c2436] transition"
                  title="Close Inspector"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3 flex-1">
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
                        <label className="text-[11px] text-slate-400">Provider</label>
                        <HelpTip text="Which app, database, AI backend, or built-in tool this node uses." />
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
                        <label className="text-[11px] text-slate-400">Action</label>
                        <HelpTip text="Exact operation to run on the selected provider. Updates automatically when you change Provider." />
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
                <HelpTip text="Injects your private style rules, preferences, and learned edit history from PostgreSQL (pgvector) into this AI step." />
              </div>

              {/* Context-aware Parameters */}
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
                          <HelpTip text="Full REST URL to call (e.g., Firestore REST endpoint or webhook URL)." />
                        </div>
                        <input
                          value={typeof cfg.url === "string" ? cfg.url : ""}
                          onChange={(e) => updateSelectedConfig("url", e.target.value)}
                          placeholder="https://api.example.com/endpoint"
                          className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-slate-400">
                            Method
                          </label>
                          <HelpTip text="HTTP verb: GET reads, POST creates, PATCH updates, PUT replaces, DELETE removes." />
                        </div>
                        <select
                          value={typeof cfg.method === "string" ? cfg.method : "POST"}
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
                            Authorization Header (opt.)
                          </label>
                          <HelpTip text="Optional auth header such as 'Bearer YOUR_TOKEN'." />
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
                            JSON Body (opt.)
                          </label>
                          <HelpTip text="JSON payload for POST/PATCH/PUT. Leave blank to forward upstream data." />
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
                          <HelpTip text="Tell the AI model what to do with incoming data." />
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
                          className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] p-2 text-xs text-white focus:outline-none focus:border-indigo-400"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-slate-400">
                              Output Key
                            </label>
                            <HelpTip text="Field name storing this step's output." />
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
                            <HelpTip text="Optional override (e.g., qwen2.5:3b, gpt-4o-mini)." />
                          </div>
                          <input
                            value={typeof cfg.model === "string" ? cfg.model : ""}
                            onChange={(e) =>
                              updateSelectedConfig("model", e.target.value)
                            }
                            placeholder="qwen2.5:3b"
                            className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-indigo-400"
                          />
                        </div>
                      </div>
                    </div>
                  );
                }

                if (selectedData.nodeType === "custom_code") {
                  return (
                    <div className="space-y-2.5 pt-2 border-t border-[#222b3d]">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                        Custom Code (E2B Sandbox)
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-slate-400">
                            What should this code do?
                          </label>
                          <HelpTip text="Describe a transformation in plain English (e.g., filter non-invoice emails and convert USD to INR). Runs safely in an isolated E2B microVM." />
                        </div>
                        <textarea
                          rows={2}
                          value={typeof cfg.intent === "string" ? cfg.intent : ""}
                          onChange={(e) => updateSelectedConfig("intent", e.target.value)}
                          placeholder="e.g., Convert amount to INR and filter out zero totals"
                          className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] p-2 text-[11px] text-white focus:outline-none focus:border-emerald-400"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={generatingCode}
                        onClick={handleGenerateCode}
                        className="w-full inline-flex items-center justify-center gap-1.5 text-[11px] font-medium bg-emerald-600/80 hover:bg-emerald-500 disabled:opacity-60 text-white py-1.5 rounded-md transition"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        {generatingCode ? "Generating..." : "Generate TypeScript"}
                      </button>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-slate-400">
                            TypeScript Code
                          </label>
                          <HelpTip text="Must export a transform(input) function. Executed only inside an isolated E2B microVM when E2B_API_KEY is set." />
                        </div>
                        <textarea
                          rows={5}
                          value={typeof cfg.code === "string" ? cfg.code : ""}
                          onChange={(e) => updateSelectedConfig("code", e.target.value)}
                          placeholder="export function transform(input) { return input; }"
                          className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] p-2 text-[10px] font-mono text-emerald-200 focus:outline-none focus:border-emerald-400"
                        />
                      </div>
                    </div>
                  );
                }

                if (
                  providerLower === "videxpulse" &&
                  selectedData.nodeType === "app_action"
                ) {
                  return (
                    <div className="space-y-2.5 pt-2 border-t border-[#222b3d]">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                        Built-In Tool Config
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-slate-400">
                            Goal / Message (opt.)
                          </label>
                          <HelpTip text="Custom prompt for vision_extract, goal for rewrite_text, or confirmation message for show_confirmation." />
                        </div>
                        <input
                          value={
                            typeof cfg.goal === "string"
                              ? cfg.goal
                              : typeof cfg.message === "string"
                                ? cfg.message
                                : typeof cfg.prompt === "string"
                                  ? cfg.prompt
                                  : ""
                          }
                          onChange={(e) =>
                            updateSelectedConfig(
                              selectedData.action === "vision_extract"
                                ? "prompt"
                                : selectedData.action === "show_confirmation"
                                  ? "message"
                                  : "goal",
                              e.target.value,
                            )
                          }
                          className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-emerald-400"
                        />
                      </div>
                    </div>
                  );
                }

                return null;
              })()}
            </div>

            <div className="p-3 border-t border-[#222b3d]">
              <button
                type="button"
                onClick={() => setPendingConfirm({ kind: "save_node" })}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-cyan-600 hover:bg-cyan-500 py-2 rounded-lg transition"
              >
                <Save className="h-3.5 w-3.5" />
                {nodeDirty ? "Save Node Changes *" : "Save Node Changes"}
              </button>
            </div>
          </aside>
        )}

        {/* Separate Sidebar 2: AI-Pilot Sidebar (AFTER Node Inspector Sidebar) */}
        {showAiPilot && (
          <aside className="w-72 border-l border-[#222b3d] bg-[#111622] flex flex-col shrink-0 overflow-y-auto p-4">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles className="h-4 w-4 text-indigo-400" />
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-200">
                AI-Pilot Sidebar
              </h2>
              <span className="ml-auto inline-flex items-center gap-1.5">
                <HelpTip text="Describe changes in plain English. On existing workflows AI-Pilot modifies your current canvas; click '+ New Workflow' in the top menu to start fresh." />
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Live
                </span>
              </span>
            </div>

            <div className="mb-3 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1.5 text-[11px] font-medium text-indigo-200 text-center">
              {isEmpty ? "Mode: Build New Workflow" : "Mode: Modify Canvas"}
            </div>

            <p className="text-xs text-slate-400 leading-relaxed mb-3">
              {isEmpty
                ? "Describe what you want to automate and AI-Pilot will build the starter nodes."
                : "Describe a change to this workflow. Use + New Workflow in the top bar to start a fresh workflow."}
            </p>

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
              {aiLoading && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-cyan-300 font-mono">
                    <span className="truncate pr-2">{aiStage}</span>
                    <span>{aiProgress}% · {aiElapsed}s</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#0a0d14] overflow-hidden border border-[#222b3d]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 transition-all duration-500 ease-out"
                      style={{ width: `${aiProgress}%` }}
                    />
                  </div>
                </div>
              )}
              <textarea
                rows={4}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder={
                  isEmpty
                    ? "e.g., Extract bill amount with OCR, wait for approval, save to PostgreSQL and show confirmation..."
                    : "e.g., Add a spam check step before saving..."
                }
                className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] p-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400 resize-none"
              />
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAiGenerate}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white text-xs font-medium py-2 transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiLoading
                  ? "Updating Graph..."
                  : isEmpty
                    ? "Generate Graph"
                    : "Modify Canvas"}
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Confirmation Popups for ALL Save / Delete Actions */}
      <ConfirmModal
        open={pendingConfirm?.kind === "save_workflow"}
        busy={saving}
        title="Save Workflow Changes?"
        message={`Save "${name}" with ${nodes.length} node(s) and ${edges.length} connection(s) to PostgreSQL?`}
        confirmLabel="Save Workflow"
        onConfirm={executeSaveWorkflow}
        onCancel={() => setPendingConfirm(null)}
      />

      <ConfirmModal
        open={pendingConfirm?.kind === "save_node"}
        busy={saving}
        title="Save Node Modifications?"
        message={`Apply and save changes to node "${selectedData?.label ?? ""}" to PostgreSQL?`}
        confirmLabel="Save Node"
        onConfirm={executeSaveWorkflow}
        onCancel={() => setPendingConfirm(null)}
      />

      <ConfirmModal
        open={pendingConfirm?.kind === "delete_node"}
        variant="danger"
        title="Delete Node?"
        message={`Remove "${selectedData?.label ?? ""}" and its connected lines from this canvas?`}
        confirmLabel="Delete Node"
        onConfirm={executeDeleteSelectedNode}
        onCancel={() => setPendingConfirm(null)}
      />

      <ConfirmModal
        open={pendingConfirm?.kind === "delete_workflow"}
        variant="danger"
        busy={deleting}
        title="Delete Workflow?"
        message={`Permanently delete "${name}" and all of its run history? This cannot be undone.`}
        confirmLabel="Delete Workflow"
        onConfirm={executeDeleteWorkflow}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}

export function WorkflowCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <WorkflowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
