"use client";

import type { ReactNode } from "react";

// A collapsible group on the Invites tab, so the page reads as a few headings instead of one long scroll.
export default function InviteSection({ title, hint, open, children }: { title: string; hint?: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="rounded-lg border border-gray-200 bg-white">
      <summary className="flex cursor-pointer list-none flex-col gap-0.5 px-4 py-3">
        <span className="font-bold text-gray-900">{title} <span className="text-gray-400">▾</span></span>
        {hint && <span className="text-xs font-normal text-gray-500">{hint}</span>}
      </summary>
      <div className="flex flex-col gap-5 border-t border-gray-100 px-4 py-4">{children}</div>
    </details>
  );
}
