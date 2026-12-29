"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { submitApprovalDecision } from "@/app/actions/runs";

export function ApprovalCard({
  workflowId,
  runId,
  nodeId,
  beforeText,
}: {
  workflowId: string;
  runId: string;
  nodeId: string;
  beforeText: string;
}) {
  const router = useRouter();
  const [text, setText] = useState(beforeText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approved" | "rejected") {
    setBusy(true);
    setError(null);
    try {
      const res = await submitApprovalDecision({
        workflowId,
        runId,
        nodeId,
        decision,
        beforeText,
        afterText: text,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 space-y-2.5">
      <div className="text-xs font-medium text-rose-200">
        Paused for Human Approval — edit before approving (diffs are saved to teach your Personal Twin in Week 4)
      </div>
      <textarea
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full rounded-md border border-[#222b3d] bg-[#0a0d14] p-2 text-xs text-white focus:outline-none focus:border-cyan-400"
      />
      {error && <p className="text-xs text-rose-300">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => decide("approved")}
          className="inline-flex items-center gap-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white px-3 py-1.5 rounded-md transition"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          Approve &amp; Resume
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => decide("rejected")}
          className="inline-flex items-center gap-1.5 text-xs font-medium border border-rose-500/30 text-rose-300 hover:bg-rose-500/15 disabled:opacity-60 px-3 py-1.5 rounded-md transition"
        >
          <X className="h-3.5 w-3.5" />
          Reject
        </button>
      </div>
    </div>
  );
}
