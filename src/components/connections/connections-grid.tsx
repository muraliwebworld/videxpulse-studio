"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, PlugZap, Unplug } from "lucide-react";
import { connectApp, disconnectApp } from "@/app/actions/connections";
import type { SupportedProvider } from "@/lib/composio";

type ConnectionRow = {
  id: string;
  provider: string;
  accountLabel: string | null;
  status: string;
};

export function ConnectionsGrid({
  providers,
  existing,
  composioReady,
}: {
  providers: SupportedProvider[];
  existing: ConnectionRow[];
  composioReady: boolean;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const byProvider = new Map(existing.map((c) => [c.provider, c]));

  async function handleConnect(providerId: string) {
    setBusyId(providerId);
    setNotice(null);
    try {
      const res = await connectApp(providerId);
      if (!res.ok) {
        setNotice(res.error);
        return;
      }
      if (res.mode === "oauth") {
        window.location.href = res.redirectUrl;
        return;
      }
      setNotice(res.message);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDisconnect(providerId: string, connectionId: string) {
    setBusyId(providerId);
    setNotice(null);
    try {
      await disconnectApp(connectionId);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {!composioReady && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <strong>Demo OAuth Mode:</strong> <code>COMPOSIO_API_KEY</code> is not set yet.
          You can link apps below in demo mode to test your canvas and run flow, then add your
          Composio key in Coolify to activate live OAuth.
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs text-cyan-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {providers.map((provider) => {
          const conn = byProvider.get(provider.id);
          const isBusy = busyId === provider.id;

          return (
            <div
              key={provider.id}
              className="rounded-xl border border-[#222b3d] bg-[#111622] p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold text-white">{provider.name}</h3>
                  {conn ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      <CheckCircle2 className="h-3 w-3" />
                      Connected
                    </span>
                  ) : (
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                      Not connected
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {provider.description}
                </p>
                {conn?.accountLabel && (
                  <p className="mt-2 text-[11px] text-cyan-300 truncate">
                    {conn.accountLabel}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-[#222b3d] flex items-center justify-between">
                <span className="text-[10px] text-slate-500">
                  {provider.sampleActions[0]}
                </span>

                {conn ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDisconnect(provider.id, conn.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/15 border border-rose-500/30 px-2.5 py-1.5 rounded-md transition"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Unplug className="h-3.5 w-3.5" />
                    )}
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleConnect(provider.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 px-3 py-1.5 rounded-md transition"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <PlugZap className="h-3.5 w-3.5" />
                    )}
                    Connect
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
