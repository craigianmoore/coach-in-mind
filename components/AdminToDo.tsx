"use client";

import { useEffect, useState } from "react";
import type { Club2CoachClubVacancy, Club2CoachCoachListing, Club2CoachShare } from "@/types/database";

type Counts = {
  pending: number; sent: number; sentLast24h: number; dailyCap: number; autoSend: boolean;
  remindersEnabled: boolean; remindersDue: number; remindersWaiting: number; clubRemindersDue: number; clubRemindersWaiting: number;
  round2Due?: number; clubRound2Due?: number; clubEnabled: boolean; clubsEligible: number;
};
type Item = { text: string; tab: string; button: string; profileEmail?: boolean };

const DAY = 86400_000;

// "What's happening" summary plus an action list for the admin. Everything is worked out from data the admin page
// already loaded, plus the mail-out counts. When there is nothing to do it says so.
export default function AdminToDo({
  coachListings, vacancies, shares, unpaidCount, supportOpen, newSignups, postcodeConflicts, go,
}: {
  coachListings: Club2CoachCoachListing[];
  vacancies: Club2CoachClubVacancy[];
  shares: Club2CoachShare[];
  unpaidCount: number;
  supportOpen: number;
  newSignups: number;
  postcodeConflicts: number;
  go: (tab: string) => void;
}) {
  const [c, setC] = useState<Counts | null>(null);
  const [noProfile, setNoProfile] = useState<number | null>(null);
  const [preview, setPreview] = useState<{ subject: string; text: string } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [nudgeBusy, setNudgeBusy] = useState(false);
  const [nudgeMsg, setNudgeMsg] = useState("");
  async function nudge(body: object) {
    const res = await fetch("/api/admin/invitations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return res.json().catch(() => ({ ok: false, error: "Unexpected response" }));
  }
  useEffect(() => {
    fetch("/api/admin/invitations").then((r) => r.json()).then((j) => j.ok && setC(j)).catch(() => {});
    fetch("/api/admin/invitations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "profile_nudge_count" }) })
      .then((r) => r.json()).then((j) => j.ok && setNoProfile(j.waiting)).catch(() => {});
  }, []);

  const now = Date.now();
  const approved = shares.filter((s) => s.status === "approved");
  const suggested = shares.filter((s) => s.status === "suggested").length;
  const liveCoaches = coachListings.filter((l) => l.status === "active" && !l.deleted_at && l.active_until && new Date(l.active_until).getTime() > now);
  const liveVacancies = vacancies.filter((v) => v.status === "active" && v.paid && !v.deleted_at);
  const filled = vacancies.filter((v) => v.status === "filled" && !v.deleted_at).length;
  const coachesMatched = new Set(approved.map((s) => s.coach_listing_id));
  const vacanciesMatched = new Set(approved.map((s) => s.club_vacancy_id));
  const coachesToMatch = liveCoaches.filter((l) => !coachesMatched.has(l.id)).length;
  const vacanciesToMatch = liveVacancies.filter((v) => !vacanciesMatched.has(v.id)).length;
  const stale = approved.filter((s) => s.outcome === "pending" && now - new Date(s.shared_at).getTime() > 14 * DAY);
  const staleVacancies = new Set(stale.map((s) => s.club_vacancy_id)).size;

  const items: Item[] = [];
  if (unpaidCount > 0) items.push({ text: `${unpaidCount} unpaid or top-up item${unpaidCount === 1 ? "" : "s"} to review (mark paid, gift free or chase).`, tab: "unpaid", button: "Open Unpaid" });
  if (suggested > 0) items.push({ text: `${suggested} suggested match${suggested === 1 ? "" : "es"} waiting for your approval.`, tab: "matches", button: "Open Matches" });
  if (vacanciesToMatch > 0) items.push({ text: `${vacanciesToMatch} live vacanc${vacanciesToMatch === 1 ? "y has" : "ies have"} no coach introduced yet. Run auto-match or share a coach by hand.`, tab: "matches", button: "Open Matches" });
  if (coachesToMatch > 0) items.push({ text: `${coachesToMatch} live coach listing${coachesToMatch === 1 ? " has" : "s have"} not been introduced to a club yet.`, tab: "matches", button: "Open Matches" });
  if (staleVacancies > 0) items.push({ text: `${staleVacancies} club${staleVacancies === 1 ? " has" : "s have"} left an introduction unanswered for over 14 days. Nudge them to say how it went (it also pauses their badge).`, tab: "matches", button: "Open Matches" });
  if (supportOpen > 0) items.push({ text: `${supportOpen} open support question${supportOpen === 1 ? "" : "s"}.`, tab: "support", button: "Open Support" });
  if (newSignups > 0) items.push({ text: `${newSignups} new sign-up${newSignups === 1 ? "" : "s"} to look at.`, tab: "people", button: "Open People" });
  if (postcodeConflicts > 0) items.push({ text: `${postcodeConflicts} postcode conflict${postcodeConflicts === 1 ? "" : "s"} to check on the Map.`, tab: "map", button: "Open Map" });

  let mailLine = "Loading mail-out status…";
  if (c) {
    const todo = c.pending + (c.remindersEnabled ? c.remindersDue + c.clubRemindersDue : 0) + (c.clubEnabled ? c.clubsEligible + (c.clubRound2Due ?? 0) : 0) + (c.round2Due ?? 0);
    const waiting = c.remindersWaiting + c.clubRemindersWaiting;
    if (todo > 0 && c.autoSend) mailLine = `Mail-out running: ${c.sentLast24h} sent in the last 24 hours, about ${todo} still to go (limit ${c.dailyCap} a day).`;
    else if (todo > 0) {
      mailLine = `Mail-out is OFF with about ${todo} emails still to send.`;
      items.push({ text: `Switch automatic sending on: about ${todo} emails are still waiting (invitations, reminders, round 2).`, tab: "invites", button: "Open Invites" });
    } else if (waiting > 0) mailLine = `Mail-out: nothing due right now. ${waiting} reminders become due in the next few days.`;
    else {
      mailLine = "Mail-out finished: everyone on the lists has been emailed.";
      items.push({ text: "The mail-out is finished. Plan the next round: load a new list, or write a new message for non-responders.", tab: "invites", button: "Open Invites" });
    }
  }
  if (noProfile && noProfile > 0) items.push({ text: `${noProfile} people have signed up but not finished a profile. Send them the "finish your profile" email.`, tab: "invites", button: "Open Invites", profileEmail: true });

  const tile = (n: number | string, label: string) => (
    <div className="rounded-lg border border-gray-200 bg-white p-3 text-center">
      <div className="text-2xl font-bold text-gray-900">{n}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  );

  return (
    <div className="mt-4 rounded-xl border-2 border-brand-navy bg-white p-4">
      <h2 className="text-lg font-bold text-gray-900">What&apos;s happening</h2>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tile(liveCoaches.length, "coaches live")}
        {tile(liveVacancies.length, "vacancies live")}
        {tile(approved.length, "introductions made")}
        {tile(filled, "roles filled")}
        {tile(c ? c.sent : "…", "invitations sent")}
      </div>
      <p className="mt-3 text-sm text-gray-700">{mailLine}</p>

      <h2 className="mt-4 text-lg font-bold text-gray-900">To do ({items.length})</h2>
      {items.length === 0 ? (
        <p className="mt-2 rounded-lg bg-green-50 p-3 text-sm text-green-800">✓ Nothing needs you right now.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {items.map((it, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <span>○ {it.text}</span>
              <button type="button" onClick={() => go(it.tab)} className="rounded-lg bg-brand-navy px-3 py-1 text-xs font-semibold text-white">
                {it.button} →
              </button>
              {it.profileEmail && (
                <div className="w-full border-t border-amber-200 pt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={nudgeBusy}
                      onClick={async () => {
                        if (!showPreview && !preview) {
                          const j = await nudge({ action: "profile_nudge_preview" });
                          if (j.ok) setPreview({ subject: j.subject, text: j.text });
                        }
                        setShowPreview((v) => !v);
                      }}
                      className="rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-semibold text-amber-950 disabled:opacity-50"
                    >
                      {showPreview ? "Hide email" : "Read the email"}
                    </button>
                    <button
                      type="button"
                      disabled={nudgeBusy}
                      onClick={async () => {
                        setNudgeBusy(true);
                        const j = await nudge({ action: "profile_nudge_test" });
                        setNudgeMsg(j.ok ? `Test sent to ${j.to}.` : j.error ?? "Failed");
                        setNudgeBusy(false);
                      }}
                      className="rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-semibold text-amber-950 disabled:opacity-50"
                    >
                      Send test to me
                    </button>
                    <button
                      type="button"
                      disabled={nudgeBusy || !noProfile}
                      onClick={async () => {
                        const n = Math.min(noProfile ?? 0, 40);
                        if (!window.confirm(`Send the "finish your profile" email to the next ${n} people who have no profile? This can't be undone.`)) return;
                        setNudgeBusy(true);
                        setNudgeMsg("");
                        const j = await nudge({ action: "profile_nudge_send", count: 40 });
                        if (j.ok) {
                          setNoProfile(j.waiting);
                          setNudgeMsg(`Sent ${j.sent}${j.failed ? `, ${j.failed} failed (picked up next time)` : ""}. ${j.waiting} still waiting.`);
                        } else setNudgeMsg(j.error ?? "Failed");
                        setNudgeBusy(false);
                      }}
                      className="rounded-lg bg-brand-navy px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Send to {Math.min(noProfile ?? 0, 40)} people with no profile
                    </button>
                  </div>
                  {nudgeMsg && <p className="mt-2 text-xs">{nudgeMsg}</p>}
                  {showPreview && preview && (
                    <div className="mt-2 rounded-lg border border-amber-200 bg-white p-3 text-xs text-gray-800">
                      <p className="font-semibold">Subject: {preview.subject}</p>
                      <p className="mt-2 whitespace-pre-wrap">{preview.text.replace(/\*\*/g, "")}</p>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
