import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Brain, Code2, Sparkles, Workflow } from "lucide-react";
import { getSession } from "@/lib/auth";

export default async function HomePage() {
  const session = await getSession();
  if (session?.user) {
    redirect("/workflows");
  }

  return (
    <main className="min-h-screen flex flex-col justify-between bg-[#0a0d14]">
      <header className="border-b border-[#222b3d] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center">
            <Workflow className="h-4 w-4 text-slate-950" />
          </div>
          <span className="font-semibold tracking-tight text-white">
            VidexPulse <span className="text-cyan-400">Studio</span>
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/studio/demo"
            className="text-sm text-slate-300 hover:text-white px-3 py-1.5 rounded-md transition"
          >
            Open Demo Canvas
          </Link>
          <Link
            href="/sign-in"
            className="text-sm font-medium bg-indigo-500 hover:bg-indigo-400 text-white px-4 py-1.5 rounded-md transition"
          >
            Sign In
          </Link>
        </div>
      </header>

      <section className="max-w-5xl mx-auto px-6 py-20 text-center">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 rounded-full px-3 py-1 mb-6">
          <Sparkles className="h-3.5 w-3.5" />
          Week 1 Foundation · Better-Auth + Postgres (`pgvector`) + React Flow
        </div>

        <h1 className="text-4xl sm:text-6xl font-bold tracking-tight text-white mb-6">
          Adaptive AI workflows that learn how{" "}
          <span className="bg-gradient-to-r from-indigo-400 to-cyan-300 bg-clip-text text-transparent">
            you
          </span>{" "}
          work.
        </h1>

        <p className="text-lg text-slate-400 max-w-2xl mx-auto mb-10">
          Beyond static templates. VidexPulse Studio pairs a visual React Flow
          canvas with your private Personal Twin Context Vault and AI-Pilot
          graph generation.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/studio/demo"
            className="inline-flex items-center gap-2 bg-gradient-to-r from-indigo-500 to-cyan-500 hover:opacity-90 text-white font-medium px-6 py-3 rounded-lg transition"
          >
            Try Interactive Canvas
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/sign-in"
            className="inline-flex items-center gap-2 border border-[#222b3d] bg-[#111622] hover:bg-[#192132] text-slate-200 font-medium px-6 py-3 rounded-lg transition"
          >
            Sign In / Create Account
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-16 text-left">
          <div className="rounded-xl border border-[#222b3d] bg-[#111622] p-5">
            <Brain className="h-5 w-5 text-cyan-400 mb-3" />
            <h3 className="font-semibold text-white mb-1">Personal Twin Vault</h3>
            <p className="text-sm text-slate-400">
              Private <code className="text-cyan-300">pgvector</code> memory in your self-hosted Postgres that learns your tone from before/after edits.
            </p>
          </div>
          <div className="rounded-xl border border-[#222b3d] bg-[#111622] p-5">
            <Sparkles className="h-5 w-5 text-indigo-400 mb-3" />
            <h3 className="font-semibold text-white mb-1">AI-Pilot Graph Builder</h3>
            <p className="text-sm text-slate-400">
              Describe workflows in plain English and stream validated Zod/JSON graphs onto your canvas.
            </p>
          </div>
          <div className="rounded-xl border border-[#222b3d] bg-[#111622] p-5">
            <Code2 className="h-5 w-5 text-emerald-400 mb-3" />
            <h3 className="font-semibold text-white mb-1">Custom TypeScript Nodes</h3>
            <p className="text-sm text-slate-400">
              Developer-friendly visual nodes backed by strict schemas and isolated sandbox execution.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#222b3d] px-6 py-4 text-center text-xs text-slate-500">
        VidexPulse Studio · Built with Next.js, Better-Auth, Docker PostgreSQL + pgvector, Drizzle ORM, and React Flow
      </footer>
    </main>
  );
}
