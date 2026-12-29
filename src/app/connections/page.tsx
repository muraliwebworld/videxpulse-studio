import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Workflow } from "lucide-react";
import { getSession } from "@/lib/auth";
import { listConnections } from "@/app/actions/connections";
import { SUPPORTED_PROVIDERS, isComposioConfigured } from "@/lib/composio";
import { ConnectionsGrid } from "@/components/connections/connections-grid";

export default async function ConnectionsPage() {
  const session = await getSession();
  if (!session?.user) {
    redirect("/sign-in");
  }

  const existing = await listConnections();

  return (
    <main className="min-h-screen bg-[#0a0d14]">
      <header className="border-b border-[#222b3d] bg-[#111622] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/workflows"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1c2436] transition"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center">
            <Workflow className="h-4 w-4 text-slate-950" />
          </div>
          <div>
            <div className="font-semibold text-white leading-tight">
              App Connections
            </div>
            <div className="text-xs text-slate-400">
              5 core creator &amp; developer apps via Composio
            </div>
          </div>
        </div>
      </header>

      <section className="max-w-5xl mx-auto px-6 py-10">
        <ConnectionsGrid
          providers={SUPPORTED_PROVIDERS}
          existing={existing}
          composioReady={isComposioConfigured()}
        />
      </section>
    </main>
  );
}
