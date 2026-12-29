import Link from "next/link";
import { redirect } from "next/navigation";
import { Workflow, ArrowRight, Sparkles } from "lucide-react";
import { getSession } from "@/lib/auth";
import { listWorkflows } from "@/app/actions/workflows";
import { WorkflowsHeaderActions } from "@/components/workflows/workflows-header";

export default async function WorkflowsPage() {
  const session = await getSession();
  if (!session?.user) {
    redirect("/sign-in");
  }

  const rows = await listWorkflows();

  return (
    <main className="min-h-screen bg-[#0a0d14]">
      <header className="border-b border-[#222b3d] bg-[#111622] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center">
            <Workflow className="h-4 w-4 text-slate-950" />
          </div>
          <div>
            <div className="font-semibold text-white leading-tight">
              VidexPulse <span className="text-cyan-400">Studio</span>
            </div>
            <div className="text-xs text-slate-400">{session.user.email}</div>
          </div>
        </div>
        <WorkflowsHeaderActions />
      </header>

      <section className="max-w-5xl mx-auto px-6 py-10">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-white">Your Workflows</h1>
          <Link
            href="/studio/demo"
            className="text-xs text-cyan-400 hover:underline inline-flex items-center gap-1"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Open starter demo canvas
          </Link>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#222b3d] bg-[#111622]/60 p-12 text-center">
            <Workflow className="h-8 w-8 text-slate-500 mx-auto mb-3" />
            <h2 className="text-base font-semibold text-white mb-1">
              No workflows yet
            </h2>
            <p className="text-sm text-slate-400">
              Click <strong>New Workflow</strong> above to create your first
              adaptive flow backed by PostgreSQL + pgvector.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rows.map((wf) => (
              <Link
                key={wf.id}
                href={`/studio/${wf.id}`}
                className="group rounded-xl border border-[#222b3d] bg-[#111622] hover:border-cyan-500/50 p-5 transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      {wf.status}
                    </span>
                    <span className="text-[11px] text-slate-500">v{wf.version}</span>
                  </div>
                  <h3 className="font-semibold text-white group-hover:text-cyan-300 transition">
                    {wf.name}
                  </h3>
                  {wf.description && (
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      {wf.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-[#222b3d] flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Updated {new Date(wf.updatedAt).toLocaleDateString()}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
