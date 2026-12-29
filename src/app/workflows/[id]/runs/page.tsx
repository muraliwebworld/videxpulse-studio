import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Activity, CheckCircle2, Clock, XCircle, PauseCircle } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getWorkflow } from "@/app/actions/workflows";
import { listWorkflowRuns } from "@/app/actions/runs";
import { ApprovalCard } from "@/components/runs/approval-card";

const STATUS_META: Record<string, { label: string; cls: string }> = {
  queued: { label: "Queued", cls: "bg-slate-700/60 text-slate-200 border-slate-600" },
  running: { label: "Running", cls: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30" },
  waiting_approval: { label: "Waiting Approval", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  succeeded: { label: "Succeeded", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  failed: { label: "Failed", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
  cancelled: { label: "Cancelled", cls: "bg-slate-800 text-slate-400 border-slate-700" },
  skipped: { label: "Skipped", cls: "bg-slate-800 text-slate-400 border-slate-700" },
  pending: { label: "Pending", cls: "bg-slate-800 text-slate-400 border-slate-700" },
};

function StatusIcon({ status }: { status: string }) {
  if (status === "succeeded") return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />;
  if (status === "failed") return <XCircle className="h-3.5 w-3.5 text-rose-400" />;
  if (status === "waiting_approval") return <PauseCircle className="h-3.5 w-3.5 text-amber-400" />;
  return <Clock className="h-3.5 w-3.5 text-slate-400" />;
}

export default async function WorkflowRunsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session?.user) {
    redirect("/sign-in");
  }

  const workflow = await getWorkflow(id);
  if (!workflow) {
    notFound();
  }

  const runs = await listWorkflowRuns(id);

  return (
    <main className="min-h-screen bg-[#0a0d14]">
      <header className="border-b border-[#222b3d] bg-[#111622] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href={`/studio/${workflow.id}`}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1c2436] transition"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <Activity className="h-5 w-5 text-cyan-400" />
          <div>
            <div className="font-semibold text-white leading-tight">
              Runs — {workflow.name}
            </div>
            <div className="text-xs text-slate-400">
              Inngest durable execution logs &amp; human approvals
            </div>
          </div>
        </div>

        <Link
          href={`/studio/${workflow.id}`}
          className="text-xs font-medium text-slate-200 border border-[#222b3d] bg-[#0a0d14] hover:bg-[#1c2436] px-3 py-1.5 rounded-md transition"
        >
          Back to Canvas
        </Link>
      </header>

      <section className="max-w-4xl mx-auto px-6 py-8 space-y-4">
        {runs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#222b3d] bg-[#111622]/60 p-10 text-center">
            <Activity className="h-7 w-7 text-slate-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-white">No runs yet</p>
            <p className="text-xs text-slate-400 mt-1">
              Open the canvas and click <strong>Run</strong> to execute this workflow via Inngest.
            </p>
          </div>
        ) : (
          runs.map((run) => {
            const meta = STATUS_META[run.status] ?? STATUS_META.queued;
            return (
              <div
                key={run.id}
                className="rounded-xl border border-[#222b3d] bg-[#111622] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-md border ${meta.cls}`}
                    >
                      <StatusIcon status={run.status} />
                      {meta.label}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">
                      {run.id.slice(0, 8)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Started {new Date(run.startedAt).toLocaleString()}
                  </div>
                </div>

                {run.errorMessage && (
                  <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {run.errorMessage}
                  </div>
                )}

                {run.steps.length > 0 && (
                  <div className="space-y-2 border-t border-[#222b3d] pt-3">
                    {run.steps.map((step) => {
                      const sm = STATUS_META[step.status] ?? STATUS_META.pending;
                      const beforeText =
                        typeof step.inputJson?.beforeText === "string"
                          ? step.inputJson.beforeText
                          : "";
                      return (
                        <div
                          key={step.id}
                          className="rounded-lg border border-[#222b3d] bg-[#0a0d14] px-3 py-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              <StatusIcon status={step.status} />
                              <span className="font-medium text-white">{step.nodeId}</span>
                              <span className="text-slate-500">{step.nodeType}</span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-400">
                              {step.durationMs !== null && <span>{step.durationMs}ms</span>}
                              <span className={`px-1.5 py-0.5 rounded border ${sm.cls}`}>
                                {sm.label}
                              </span>
                            </div>
                          </div>

                          {step.errorMessage && (
                            <p className="mt-1.5 text-xs text-rose-300">{step.errorMessage}</p>
                          )}

                          {step.outputJson && (
                            <pre className="mt-2 text-[11px] text-slate-300 bg-[#111622] rounded p-2 overflow-x-auto max-h-40">
                              {JSON.stringify(step.outputJson, null, 2)}
                            </pre>
                          )}

                          {step.status === "waiting_approval" && (
                            <ApprovalCard
                              workflowId={workflow.id}
                              runId={run.id}
                              nodeId={step.nodeId}
                              beforeText={beforeText}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>
    </main>
  );
}
