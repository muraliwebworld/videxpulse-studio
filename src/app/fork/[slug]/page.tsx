import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { GitFork, Workflow } from "lucide-react";
import { getDb, isDatabaseConfigured } from "@/db";
import { workflows } from "@/db/schema";
import { getSession } from "@/lib/auth";
import type { WorkflowGraph } from "@/lib/workflow/schema";
import { ForkAdaptClient } from "@/components/fork/fork-adapt-client";

export default async function ForkWorkflowPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!isDatabaseConfigured()) notFound();

  const db = getDb();
  const [wf] = await db
    .select({
      name: workflows.name,
      description: workflows.description,
      graphJson: workflows.graphJson,
      version: workflows.version,
    })
    .from(workflows)
    .where(and(eq(workflows.shareSlug, slug), eq(workflows.isShareable, true)))
    .limit(1);

  if (!wf) notFound();

  const session = await getSession();
  const graph = wf.graphJson as WorkflowGraph;

  return (
    <main className="min-h-screen bg-[#0a0d14] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-xl rounded-2xl border border-[#222b3d] bg-[#111622] p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-white font-semibold">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center">
              <Workflow className="h-4 w-4 text-slate-950" />
            </div>
            VidexPulse <span className="text-cyan-400">Studio</span>
          </Link>
          <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            <GitFork className="h-3 w-3" />
            Fork &amp; Adapt
          </span>
        </div>

        <div>
          <h1 className="text-2xl font-bold text-white">{wf.name}</h1>
          <p className="text-sm text-slate-400 mt-1">
            {wf.description ||
              "Forking inspects your connected apps and Personal Twin Vault, automatically adapting nodes before opening your canvas."}
          </p>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Included Steps ({graph.nodes.length})
          </div>
          <div className="space-y-1.5">
            {graph.nodes.map((node, i) => (
              <div
                key={node.id}
                className="flex items-center justify-between rounded-lg border border-[#222b3d] bg-[#0a0d14] px-3 py-2 text-xs"
              >
                <span className="text-white font-medium">
                  {i + 1}. {node.data.label}
                </span>
                <span className="text-slate-400 font-mono text-[11px]">
                  {[node.data.provider, node.data.action].filter(Boolean).join(" · ")}
                </span>
              </div>
            ))}
          </div>
        </div>

        <ForkAdaptClient slug={slug} isSignedIn={Boolean(session?.user)} />
      </div>
    </main>
  );
}
