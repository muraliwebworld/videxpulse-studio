"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Bot,
  Code2,
  PlugZap,
  ShieldCheck,
  Zap,
  Brain,
} from "lucide-react";
import type { WorkflowNodeType } from "@/lib/workflow/schema";
import { cn } from "@/lib/utils";

export type StudioNodeData = {
  label: string;
  provider?: string;
  action?: string;
  config: Record<string, unknown>;
  usePersonalVault: boolean;
  nodeType: WorkflowNodeType;
};

const NODE_STYLE: Record<
  WorkflowNodeType,
  { badge: string; accent: string; border: string; icon: typeof Zap; title: string }
> = {
  trigger: {
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    accent: "text-amber-400",
    border: "border-amber-500/40",
    icon: Zap,
    title: "Trigger",
  },
  ai_agent: {
    badge: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
    accent: "text-indigo-400",
    border: "border-indigo-500/40",
    icon: Bot,
    title: "AI Agent",
  },
  custom_code: {
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    accent: "text-emerald-400",
    border: "border-emerald-500/40",
    icon: Code2,
    title: "Custom Code",
  },
  app_action: {
    badge: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
    accent: "text-cyan-400",
    border: "border-cyan-500/40",
    icon: PlugZap,
    title: "App Action",
  },
  human_approval: {
    badge: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    accent: "text-rose-400",
    border: "border-rose-500/40",
    icon: ShieldCheck,
    title: "Human Approval",
  },
};

export function StudioCustomNode({ data, selected }: NodeProps) {
  const nodeData = data as unknown as StudioNodeData;
  const style = NODE_STYLE[nodeData.nodeType] ?? NODE_STYLE.app_action;
  const Icon = style.icon;

  return (
    <div
      className={cn(
        "w-60 rounded-xl border bg-[#111622] px-3.5 py-3 shadow-lg transition",
        selected ? "ring-2 ring-cyan-400/70 border-cyan-400" : style.border,
      )}
    >
      {nodeData.nodeType !== "trigger" && (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-3 !w-3 !bg-slate-300 !border-2 !border-[#0a0d14]"
        />
      )}

      <div className="flex items-center justify-between gap-2 mb-2">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide",
            style.badge,
          )}
        >
          <Icon className="h-3 w-3" />
          {style.title}
        </span>

        {nodeData.usePersonalVault && (
          <span
            title="Uses your Personal Twin Context Vault"
            className="inline-flex items-center gap-1 text-[10px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 rounded px-1.5 py-0.5"
          >
            <Brain className="h-2.5 w-2.5" />
            Vault
          </span>
        )}
      </div>

      <div className="text-sm font-medium text-white leading-snug">
        {nodeData.label}
      </div>

      {(nodeData.provider || nodeData.action) && (
        <div className="mt-1.5 text-[11px] text-slate-400 truncate">
          {[nodeData.provider, nodeData.action].filter(Boolean).join(" · ")}
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !bg-cyan-400 !border-2 !border-[#0a0d14]"
      />
    </div>
  );
}
