"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  deleteExtractedRecord,
  extractAndSaveBill,
  runRewriteTool,
  runSpamTool,
  runVisionTool,
} from "@/app/actions/tools";

type RecordRow = {
  id: string;
  merchantName: string;
  amount: string;
  currency: string;
  category: string;
  billingCycle: string;
  receiptDate: string | null;
  confidence: string;
};

type Tab = "bill" | "vision" | "spam" | "grammar";

export function ToolsWorkbench({ initialRecords }: { initialRecords: RecordRow[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("bill");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Bill OCR state (pre-filled with INR ₹ -> 7 artifact example from Android app!)
  const [billText, setBillText] = useState(
    "To SARWA 7500 OCT'26 Subscription Pay again Completed State Bank of India 3749 UPI transaction ID 628329642613",
  );
  const [billResult, setBillResult] = useState<Record<string, unknown> | null>(null);

  // Vision state
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [visionPrompt, setVisionPrompt] = useState(
    "Identify all objects in this image and extract any visible invoice/bill text or amounts.",
  );
  const [visionResult, setVisionResult] = useState<Record<string, unknown> | null>(null);

  // Spam state
  const [spamAuthor, setSpamAuthor] = useState("");
  const [spamText, setSpamText] = useState("");
  const [spamResult, setSpamResult] = useState<{
    isSpam: boolean;
    score: number;
    reason: string;
    action: string;
    engine: string;
  } | null>(null);

  // Grammar state
  const [grammarText, setGrammarText] = useState("");
  const [grammarGoal, setGrammarGoal] = useState(
    "Fix grammar mistakes and rewrite in a clear, friendly, concise tone.",
  );
  const [grammarResult, setGrammarResult] = useState<{
    corrected: string;
    notes: string;
    mode: string;
  } | null>(null);

  // Client-side resize so large phone photos stay fast and under body limits
  const handleImageUpload = (file: File | null) => {
    if (!file) return;
    setError(null);
    setVisionResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const img = new Image();
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          setImageDataUrl(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setImageDataUrl(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  async function handleExtractBill() {
    if (!billText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await extractAndSaveBill(billText);
      setBillResult(res.parsed as unknown as Record<string, unknown>);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bill extraction failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRecord(id: string) {
    setError(null);
    try {
      await deleteExtractedRecord(id);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete record.");
    }
  }

  async function handleVision() {
    if (!imageDataUrl) return;
    setBusy(true);
    setError(null);
    setVisionResult(null);
    try {
      const res = await runVisionTool({ imageDataUrl, prompt: visionPrompt });
      if (res.mode === "error" || res.mode === "unconfigured") {
        setError(res.result);
      } else {
        setVisionResult(res as unknown as Record<string, unknown>);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Image analysis failed. Make sure AI_VISION_MODEL is a vision-capable model (e.g., llama3.2-vision or qwen2.5vl).",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSpam() {
    if (!spamText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runSpamTool({ text: spamText, author: spamAuthor });
      setSpamResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Spam check failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGrammar() {
    if (!grammarText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runRewriteTool({ text: grammarText, goal: grammarGoal });
      setGrammarResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Grammar rewrite failed.");
    } finally {
      setBusy(false);
    }
  }

  const tabs: { id: Tab; label: string; icon: typeof FileText }[] = [
    { id: "bill", label: "Bill OCR → DB & CSV", icon: FileText },
    { id: "vision", label: "Image & Doc Finder", icon: ImageIcon },
    { id: "spam", label: "Spam Detector", icon: ShieldAlert },
    { id: "grammar", label: "Grammar & Rewrite", icon: Sparkles },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 text-xs font-medium px-3.5 py-2 rounded-lg border transition ${
                tab === t.id
                  ? "bg-indigo-500/20 text-indigo-200 border-indigo-500/40"
                  : "bg-[#111622] text-slate-300 border-[#222b3d] hover:bg-[#1c2436]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200 leading-relaxed">
          {error}
        </div>
      )}

      {/* Tab 1: Bill OCR */}
      {tab === "bill" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#222b3d] bg-[#111622] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">
              Extract Amount &amp; Merchant from Receipt / Bill OCR Text
            </h2>
            <p className="text-xs text-slate-400">
              Uses the same multi-currency &amp; INR artifact normalizer (<code>₹ → 7</code> fix,
              bank digit exclusion, word amounts) ported from your{" "}
              <strong className="text-slate-200">VidexPulseExpenseTracker</strong> Android app, plus
              optional AI cross-check.
            </p>
            <textarea
              rows={4}
              value={billText}
              onChange={(e) => setBillText(e.target.value)}
              className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] p-3 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleExtractBill}
                className="inline-flex items-center gap-2 text-xs font-medium bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white px-4 py-2 rounded-lg transition"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Extract &amp; Save to PostgreSQL
              </button>
              <a
                href="/api/reports/csv"
                className="inline-flex items-center gap-2 text-xs font-medium border border-[#222b3d] bg-[#0a0d14] hover:bg-[#1c2436] text-cyan-300 px-4 py-2 rounded-lg transition"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV Report
              </a>
            </div>
            {billResult && (
              <pre className="text-[11px] text-emerald-200 bg-[#0a0d14] border border-emerald-500/30 rounded-lg p-3 overflow-x-auto">
                {JSON.stringify(billResult, null, 2)}
              </pre>
            )}
          </div>

          <div className="rounded-xl border border-[#222b3d] bg-[#111622] p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">
                Saved Bill Records ({initialRecords.length})
              </h3>
            </div>
            {initialRecords.length === 0 ? (
              <p className="text-xs text-slate-400">
                No extracted bills yet. Run an extraction above to populate your CSV report.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 border-b border-[#222b3d]">
                    <tr>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Merchant</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Cycle</th>
                      <th className="py-2 pr-3">Conf.</th>
                      <th className="py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {initialRecords.map((r) => (
                      <tr key={r.id} className="border-b border-[#222b3d]/60 text-slate-200">
                        <td className="py-2 pr-3 font-mono text-[11px]">{r.receiptDate}</td>
                        <td className="py-2 pr-3 font-medium text-white">{r.merchantName}</td>
                        <td className="py-2 pr-3 text-emerald-300 font-medium">
                          {r.currency} {r.amount}
                        </td>
                        <td className="py-2 pr-3">{r.category}</td>
                        <td className="py-2 pr-3">{r.billingCycle}</td>
                        <td className="py-2 pr-3">{Math.round(Number(r.confidence) * 100)}%</td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(r.id)}
                            className="p-1 text-rose-400 hover:bg-rose-500/15 rounded"
                            title="Delete record"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Vision / Image Object & Field Finder */}
      {tab === "vision" && (
        <div className="rounded-xl border border-[#222b3d] bg-[#111622] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">
            Identify Objects &amp; Extract Requested Fields from Images
          </h2>
          <p className="text-xs text-slate-400">
            Requires a <strong className="text-slate-200">vision-capable model</strong>.
            If your default <code>AI_MODEL</code> is text-only (like <code>qwen2.5:3b</code>),
            set <code>AI_VISION_MODEL=llama3.2-vision</code> or <code>qwen2.5vl</code> in Coolify.
            Large photos are auto-resized before upload.
          </p>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => handleImageUpload(e.target.files?.[0] ?? null)}
            className="text-xs text-slate-300"
          />
          {imageDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageDataUrl}
              alt="Uploaded preview"
              className="max-h-56 rounded-lg border border-[#222b3d]"
            />
          )}
          <textarea
            rows={3}
            value={visionPrompt}
            onChange={(e) => setVisionPrompt(e.target.value)}
            className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] p-3 text-xs text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="button"
            disabled={busy || !imageDataUrl}
            onClick={handleVision}
            className="inline-flex items-center gap-2 text-xs font-medium bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white px-4 py-2 rounded-lg transition"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Analyze Image
          </button>
          {visionResult && (
            <pre className="text-[11px] text-slate-200 bg-[#0a0d14] border border-[#222b3d] rounded-lg p-3 overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(visionResult, null, 2)}
            </pre>
          )}
        </div>
      )}

      {/* Tab 3: Spam Detector */}
      {tab === "spam" && (
        <div className="rounded-xl border border-[#222b3d] bg-[#111622] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">
            Identify Spam Users &amp; Content
          </h2>
          <input
            value={spamAuthor}
            onChange={(e) => setSpamAuthor(e.target.value)}
            placeholder="Optional username / email"
            className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
          />
          <textarea
            rows={4}
            value={spamText}
            onChange={(e) => setSpamText(e.target.value)}
            placeholder="Paste a comment, email, DM, or signup bio to check for spam..."
            className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] p-3 text-xs text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="button"
            disabled={busy || !spamText.trim()}
            onClick={handleSpam}
            className="inline-flex items-center gap-2 text-xs font-medium bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white px-4 py-2 rounded-lg transition"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Check for Spam
          </button>
          {spamResult && (
            <div className="rounded-lg border border-[#222b3d] bg-[#0a0d14] p-3 text-xs space-y-1">
              <div className="font-semibold text-white">
                Decision:{" "}
                <span className="uppercase text-cyan-300">{spamResult.action}</span>{" "}
                · Score: {Math.round(spamResult.score * 100)}% ({spamResult.engine})
              </div>
              <p className="text-slate-300">{spamResult.reason}</p>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Grammar & Rewrite */}
      {tab === "grammar" && (
        <div className="rounded-xl border border-[#222b3d] bg-[#111622] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">
            Correct Grammar &amp; Reformat Sentences / Descriptions
          </h2>
          <input
            value={grammarGoal}
            onChange={(e) => setGrammarGoal(e.target.value)}
            className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
          />
          <textarea
            rows={5}
            value={grammarText}
            onChange={(e) => setGrammarText(e.target.value)}
            placeholder="Paste rough notes, emails, or product descriptions..."
            className="w-full rounded-lg border border-[#222b3d] bg-[#0a0d14] p-3 text-xs text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="button"
            disabled={busy || !grammarText.trim()}
            onClick={handleGrammar}
            className="inline-flex items-center gap-2 text-xs font-medium bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white px-4 py-2 rounded-lg transition"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Fix Grammar &amp; Rewrite
          </button>
          {grammarResult && (
            <div className="rounded-lg border border-[#222b3d] bg-[#0a0d14] p-3 text-xs space-y-2">
              <div className="whitespace-pre-wrap text-white">{grammarResult.corrected}</div>
              <div className="text-[11px] text-slate-400 border-t border-[#222b3d] pt-2">
                {grammarResult.notes}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
