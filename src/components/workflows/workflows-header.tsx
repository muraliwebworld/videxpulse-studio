"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Brain, LogOut, PlugZap, Plus, Loader2, Wrench } from "lucide-react";
import { createWorkflow } from "@/app/actions/workflows";
import { signOut } from "@/lib/auth-client";

export function WorkflowsHeaderActions() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  async function handleCreate() {
    setCreating(true);
    try {
      const wf = await createWorkflow({ name: "Untitled Workflow" });
      router.push(`/studio/${wf.id}`);
    } finally {
      setCreating(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2.5">
      <Link
        href="/vault"
        className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white border border-[#222b3d] bg-[#0a0d14] hover:bg-[#1c2436] px-3 py-1.5 rounded-lg transition"
      >
        <Brain className="h-4 w-4 text-cyan-400" />
        Twin Vault
      </Link>
      <Link
        href="/tools"
        className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white border border-[#222b3d] bg-[#0a0d14] hover:bg-[#1c2436] px-3 py-1.5 rounded-lg transition"
      >
        <Wrench className="h-4 w-4 text-emerald-400" />
        Tools
      </Link>
      <Link
        href="/connections"
        className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white border border-[#222b3d] bg-[#0a0d14] hover:bg-[#1c2436] px-3 py-1.5 rounded-lg transition"
      >
        <PlugZap className="h-4 w-4 text-cyan-400" />
        Connections
      </Link>
      <button
        type="button"
        onClick={handleCreate}
        disabled={creating}
        className="inline-flex items-center gap-1.5 text-sm font-medium bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white px-3.5 py-1.5 rounded-lg transition"
      >
        {creating ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Plus className="h-4 w-4" />
        )}
        New Workflow
      </button>
      <button
        type="button"
        onClick={handleSignOut}
        className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white border border-[#222b3d] bg-[#0a0d14] hover:bg-[#1c2436] px-3 py-1.5 rounded-lg transition"
      >
        <LogOut className="h-4 w-4" />
        Sign Out
      </button>
    </div>
  );
}
