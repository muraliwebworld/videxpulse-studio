"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { GitFork, Loader2 } from "lucide-react";
import { forkAndAdaptWorkflow } from "@/app/actions/share";

export function ForkAdaptClient({
  slug,
  isSignedIn,
}: {
  slug: string;
  isSignedIn: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFork() {
    if (!isSignedIn) {
      router.push("/sign-in");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await forkAndAdaptWorkflow(slug);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/studio/${res.workflowId}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={handleFork}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 hover:opacity-90 disabled:opacity-60 text-white text-sm font-medium py-3 transition"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <GitFork className="h-4 w-4" />
        )}
        {isSignedIn ? "Fork & Adapt to My Studio" : "Sign In to Fork & Adapt"}
      </button>
    </div>
  );
}
