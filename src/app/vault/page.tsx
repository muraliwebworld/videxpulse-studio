import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Brain } from "lucide-react";
import { getSession } from "@/lib/auth";
import { listOutputDiffs, listVaultMemories } from "@/app/actions/vault";
import { VaultClient } from "@/components/vault/vault-client";

export default async function VaultPage() {
  const session = await getSession();
  if (!session?.user) {
    redirect("/sign-in");
  }

  const [memories, diffs] = await Promise.all([
    listVaultMemories(),
    listOutputDiffs(),
  ]);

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
          <Brain className="h-5 w-5 text-cyan-400" />
          <div>
            <div className="font-semibold text-white leading-tight">
              Personal Twin Context Vault
            </div>
            <div className="text-xs text-slate-400">
              Private pgvector memory &amp; &ldquo;Learn from my edits&rdquo; history
            </div>
          </div>
        </div>
      </header>

      <section className="max-w-5xl mx-auto px-6 py-10">
        <VaultClient memories={memories} diffs={diffs} />
      </section>
    </main>
  );
}
