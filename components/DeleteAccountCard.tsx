"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Self-service account deletion (profile page). Type DELETE to confirm.
export default function DeleteAccountCard() {
  const router = useRouter();
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: text.trim() }),
      });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !j.ok) {
        setError(j.error ?? "Couldn't delete your account. Please contact us through Report an Issue.");
        setBusy(false);
        return;
      }
      await supabase.auth.signOut();
      router.replace("/?deleted=1");
    } catch {
      setError("Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mt-8 rounded-lg border border-red-200 bg-red-50/40 p-4">
      <h2 className="text-base font-semibold text-red-900">Delete my account</h2>
      {!open ? (
        <>
          <p className="mt-1 text-sm text-gray-700">
            Permanently remove your profile and everything you've listed on Coach In Mind.
          </p>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-800 hover:bg-red-50"
          >
            Delete my account…
          </button>
        </>
      ) : (
        <div className="mt-2 space-y-3 text-sm text-gray-800">
          <p>
            This removes your profile and every listing or vacancy you hold on Club 2 Coach and Coach 2 Mentor, and you
            will be signed out. It can't be undone.
          </p>
          <p>
            If you have made a payment, your personal details are removed and made anonymous, but the payment record
            itself is kept for our accounts.
          </p>
          <label className="block">
            Type <strong>DELETE</strong> to confirm
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="mt-1 block w-full rounded border border-gray-300 p-2"
              autoComplete="off"
            />
          </label>
          {error && <p className="text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || text.trim() !== "DELETE"}
              onClick={remove}
              className="rounded-lg bg-red-700 px-3 py-1.5 font-medium text-white disabled:opacity-40"
            >
              {busy ? "Deleting…" : "Permanently delete my account"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setText("");
                setError(null);
              }}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
