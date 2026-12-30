"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Brain,
  CheckCircle2,
  GitCompare,
  Loader2,
  PauseCircle,
  Plus,
  Trash2,
} from "lucide-react";
import {
  addVaultMemory,
  deleteVaultMemory,
  toggleVaultMemory,
} from "@/app/actions/vault";
import { HelpTip } from "@/components/ui/help-tip";

type MemoryRow = {
  id: string;
  kind: string;
  content: string;
  sourceProvider: string | null;
  isActive: boolean;
  createdAt: Date;
};

type DiffRow = {
  id: string;
  nodeId: string;
  beforeText: string;
  afterText: string;
  learnedRule: string | null;
  createdAt: Date;
};

const KIND_OPTIONS = [
  {
    value: "tone",
    label: "Tone / Writing Style",
    desc: "Always applied to AI Agent & AI-Pilot nodes (e.g., short, friendly, sign off as Murali).",
    badge: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  },
  {
    value: "rule",
    label: "Personal / Business Rule",
    desc: "Constraints the AI should respect (e.g., never promise discounts without approval).",
    badge: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  {
    value: "note",
    label: "Background Note",
    desc: "Facts, product details, or FAQs pulled automatically when relevant.",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  {
    value: "contact",
    label: "Frequent Contact",
    desc: "Context about clients, teammates, or vendors you interact with often.",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  {
    value: "edit_diff",
    label: "Learned from Edit",
    desc: "Automatically created when you edit an AI draft during Human Approval.",
    badge: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
];

const APP_OPTIONS = [
  { value: "", label: "All Apps (Global)" },
  { value: "gmail", label: "Gmail" },
  { value: "github", label: "GitHub" },
  { value: "x", label: "X / Twitter" },
  { value: "notion", label: "Notion" },
  { value: "firebase", label: "Firebase" },
  { value: "videxpulse", label: "VidexPulse Tools" },
];

export function VaultClient({
  memories,
  diffs,
}: {
  memories: MemoryRow[];
  diffs: DiffRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"memories" | "diffs">("memories");
  const [kind, setKind] = useState("tone");
  const [content, setContent] = useState("");
  const [sourceProvider, setSourceProvider] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedKind = KIND_OPTIONS.find((k) => k.value === kind) ?? KIND_OPTIONS[0];

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await addVaultMemory({
        kind,
        content,
        sourceProvider: sourceProvider || undefined,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setContent("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(row: MemoryRow) {
    await toggleVaultMemory(row.id, !row.isActive);
    router.refresh();
  }

  async function handleDelete(id: string) {
    await deleteVaultMemory(id);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* Plain-English Intro for First-Time Users */}
      <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/20 p-4 text-xs text-slate-200 leading-relaxed">
        <div className="flex items-center gap-2 font-semibold text-cyan-300 mb-1">
          <Brain className="h-4 w-4" />
          What is your Personal Twin Vault?
        </div>
        This is your <strong>private AI memory</strong> stored inside PostgreSQL (<code>pgvector</code>).
        Add your writing style, business rules, or product notes once — every AI node with{" "}
        <strong>Use Personal Twin Vault</strong> enabled automatically uses them. Whenever you edit an
        AI draft during <strong>Human Approval</strong>, VidexPulse automatically learns the rule and
        adds it below.
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab("memories")}
          className={`inline-flex items-center gap-2 text-xs font-medium px-3.5 py-2 rounded-lg border transition ${
            tab === "memories"
              ? "bg-indigo-500/20 text-indigo-200 border-indigo-500/40"
              : "bg-[#111622] text-slate-300 border-[#222b3d] hover:bg-[#1c2436]"
          }`}
        >
          <Brain className="h-3.5 w-3.5" />
          Saved Memories ({memories.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("diffs")}
          className={`inline-flex items-center gap-2 text-xs font-medium px-3.5 py-2 rounded-lg border transition ${
            tab === "diffs"
              ? "bg-indigo-500/20 text-indigo-200 border-indigo-500/40"
              : "bg-[#111622] text-slate-300 border-[#222b3d] hover:bg-[#1c2436]"
          }`}
        >
          <GitCompare className="h-3.5 w-3.5" />
          Learned from Your Edits ({diffs.length})
        </button>
      </div>

      {tab === "memories" && (
        <div className="space-y-6">
          {/* Add Memory Form */}
          <form
            onSubmit={handleAdd}
            className="rounded-xl border border-[#222b3d] bg-[#111622] p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-white">Add a Personal Memory or Rule</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-300">Memory Type</label>
                  <HelpTip text="Choose 'Tone / Writing Style' for rules that should always apply, or 'Rule' / 'Note' for context pulled when relevant." />
                </div>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                  className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                >
                  {KIND_OPTIONS.filter((k) => k.value !== "edit_diff").map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">{selectedKind.desc}</p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-300">Related App (optional)</label>
                  <HelpTip text="Leave as 'All Apps' to apply everywhere, or pick an app like Gmail or GitHub to label where this memory came from." />
                </div>
                <select
                  value={sourceProvider}
                  onChange={(e) => setSourceProvider(e.target.value)}
                  className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                >
                  {APP_OPTIONS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs text-slate-300">Rule, Tone, or Note</label>
                <HelpTip text="Write a short, clear sentence the AI should follow. Example: 'Keep client replies under 4 lines, friendly, and sign off as Murali.'" />
              </div>
              <textarea
                rows={3}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="e.g., Keep email replies friendly, under 4 sentences, no corporate jargon, and always sign off with 'Thanks, Murali'."
                className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] p-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white text-xs font-medium px-4 py-2 transition"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Save to Twin Vault
            </button>
          </form>

          {/* Saved Memories List */}
          <div className="space-y-2.5">
            {memories.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#222b3d] bg-[#111622]/60 p-10 text-center text-xs text-slate-400">
                No memories saved yet. Add your first writing style rule above — AI-Pilot and every
                AI Agent node will use it automatically.
              </div>
            ) : (
              memories.map((m) => {
                const meta = KIND_OPTIONS.find((k) => k.value === m.kind) ?? KIND_OPTIONS[2];
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border bg-[#111622] p-4 flex items-start justify-between gap-4 ${
                      m.isActive ? "border-[#222b3d]" : "border-[#222b3d]/50 opacity-60"
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-medium uppercase px-2 py-0.5 rounded border ${meta.badge}`}
                        >
                          {meta.label}
                        </span>
                        {m.sourceProvider && (
                          <span className="text-[10px] text-slate-400 bg-[#0a0d14] border border-[#222b3d] px-2 py-0.5 rounded">
                            {m.sourceProvider}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500">
                          {new Date(m.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm text-white leading-snug">{m.content}</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggle(m)}
                        title={m.isActive ? "Pause memory" : "Activate memory"}
                        className="p-1.5 rounded-md border border-[#222b3d] bg-[#0a0d14] text-slate-300 hover:text-white transition"
                      >
                        {m.isActive ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <PauseCircle className="h-3.5 w-3.5 text-amber-400" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(m.id)}
                        title="Delete memory"
                        className="p-1.5 rounded-md border border-[#222b3d] bg-[#0a0d14] text-rose-400 hover:bg-rose-500/15 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === "diffs" && (
        <div className="space-y-3">
          {diffs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#222b3d] bg-[#111622]/60 p-10 text-center text-xs text-slate-400">
              No edits captured yet. When a workflow pauses at a{" "}
              <strong>Human Approval</strong> node and you tweak the AI draft before approving, the{" "}
              <code>before</code> vs <code>after</code> diff and distilled rule appear here.
            </div>
          ) : (
            diffs.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-[#222b3d] bg-[#111622] p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-mono">Node: {d.nodeId}</span>
                  <span>{new Date(d.createdAt).toLocaleString()}</span>
                </div>
                {d.learnedRule && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 px-3 py-2 text-xs text-rose-200">
                    <strong>Learned Rule:</strong> {d.learnedRule}
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-[#222b3d] bg-[#0a0d14] p-3">
                    <div className="text-[10px] uppercase text-slate-500 mb-1">
                      Before (AI Draft)
                    </div>
                    <p className="text-slate-300 whitespace-pre-wrap">{d.beforeText}</p>
                  </div>
                  <div className="rounded-lg border border-emerald-500/20 bg-[#0a0d14] p-3">
                    <div className="text-[10px] uppercase text-emerald-400 mb-1">
                      After (Your Edit)
                    </div>
                    <p className="text-white whitespace-pre-wrap">{d.afterText}</p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
