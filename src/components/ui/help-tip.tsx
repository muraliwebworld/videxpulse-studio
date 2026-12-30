"use client";

import { useState } from "react";

export function HelpTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={text}
        className="h-4 w-4 rounded-full border border-slate-500/70 text-[10px] font-semibold leading-none text-slate-300 hover:border-cyan-400 hover:text-cyan-300 flex items-center justify-center transition"
      >
        ?
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute right-0 bottom-full mb-1.5 z-50 w-56 rounded-lg border border-[#334155] bg-[#0f172a] px-2.5 py-2 text-[11px] font-normal normal-case tracking-normal text-slate-200 shadow-2xl leading-snug"
        >
          {text}
        </span>
      )}
    </span>
  );
}
