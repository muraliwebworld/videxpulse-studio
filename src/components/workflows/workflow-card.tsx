"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Trash2 } from "lucide-react";
import { deleteWorkflow } from "@/app/actions/workflows";
import { ConfirmModal } from "@/components/ui/confirm-modal";

type WorkflowCardItem = {
  id: string;
  name: string;
  description: string;
  status: string;
  version: number;
  updatedAt: Date;
};

export function WorkflowCard({ wf }: { wf: WorkflowCardItem }) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteWorkflow(wf.id);
      setConfirmOpen(false);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="group rounded-xl border border-[#222b3d] bg-[#111622] hover:border-cyan-500/50 p-5 transition flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              {wf.status}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500">v{wf.version}</span>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                title="Delete workflow"
                className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/15 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <Link href={`/studio/${wf.id}`} className="block">
            <h3 className="font-semibold text-white group-hover:text-cyan-300 transition">
              {wf.name}
            </h3>
            {wf.description && (
              <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                {wf.description}
              </p>
            )}
          </Link>
        </div>

        <Link
          href={`/studio/${wf.id}`}
          className="mt-4 pt-3 border-t border-[#222b3d] flex items-center justify-between text-xs text-slate-400 hover:text-cyan-300 transition"
        >
          <span>Updated {new Date(wf.updatedAt).toLocaleDateString()}</span>
          <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition" />
        </Link>
      </div>

      <ConfirmModal
        open={confirmOpen}
        variant="danger"
        busy={deleting}
        title="Delete Workflow?"
        message={`Are you sure you want to permanently delete "${wf.name}" and its run history? This cannot be undone.`}
        confirmLabel="Delete Workflow"
        onConfirm={handleDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
