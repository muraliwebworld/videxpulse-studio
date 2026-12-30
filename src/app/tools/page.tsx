import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Wrench } from "lucide-react";
import { getSession } from "@/lib/auth";
import { listExtractedRecords } from "@/app/actions/tools";
import { ToolsWorkbench } from "@/components/tools/tools-workbench";

export default async function ToolsPage() {
  const session = await getSession();
  if (!session?.user) {
    redirect("/sign-in");
  }

  const records = await listExtractedRecords();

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
          <Wrench className="h-5 w-5 text-cyan-400" />
          <div>
            <div className="font-semibold text-white leading-tight">
              Productivity Tool Kit
            </div>
            <div className="text-xs text-slate-400">
              Bill OCR → DB/CSV, Image Object Finder, Spam Detection &amp; Grammar Fixer
            </div>
          </div>
        </div>
      </header>

      <section className="max-w-5xl mx-auto px-6 py-10">
        <ToolsWorkbench initialRecords={records} />
      </section>
    </main>
  );
}
