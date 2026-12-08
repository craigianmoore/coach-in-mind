"use client";

import { useEffect, useState } from "react";
import { REGIONS_BY_STATE } from "@/lib/constants";
import InviteSection from "@/components/InviteSection";
import type { Counts } from "@/components/InvitationsPanel";

type ClubRow = { club: string; region: string; email: string; status: string };

// Admin tool for inviting Victorian clubs. Switched OFF until you turn it on. Invitations only go to clubs whose region
// is ticked here, so clubs are invited where coaches already are. Needs a master-admin session; sending happens on the
// server alongside the coach invitations (see the Invites tab above).
export default function ClubInvitationsPanel() {
  const STATES = [
    { code: "VIC", label: "Victoria" },
    { code: "TAS", label: "Tasmania" },
  ];
  const [states, setStates] = useState<string[]>(["VIC"]); // states club invitations go to
  const [workState, setWorkState] = useState("VIC"); // the state the list, CSV and add-by-hand steps below work on
  const workRegions = REGIONS_BY_STATE[workState] as readonly string[];
  const [counts, setCounts] = useState<Counts | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [share, setShare] = useState(25);
  const [regions, setRegions] = useState<string[]>([]);
  const [rows, setRows] = useState<ClubRow[] | null>(null);
  const [optout, setOptout] = useState("");
  const [addClub, setAddClub] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addRegion, setAddRegion] = useState("");
  const [addSecond, setAddSecond] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [ab, setAb] = useState<Record<"A" | "B" | "C", { sent: number; signedUp: number; optout: number }> | null>(null);

  async function call(body?: object) {
    const res = await fetch("/api/admin/invitations", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
    return res.json().catch(() => ({ ok: false, error: "Unexpected response" }));
  }

  function apply(j: Counts) {
    setCounts(j);
    setEnabled(j.clubEnabled);
    setShare(j.clubShare);
    setRegions(j.clubRegions ?? []);
    setStates(j.clubStates && j.clubStates.length ? j.clubStates : ["VIC"]);
  }

  useEffect(() => {
    call().then((j) => {
      if (j.ok) apply(j);
    });
  }, []);

  async function run(body: object, done: (j: any) => string) {
    setBusy(true);
    setMsg("");
    const j = await call(body);
    setMsg(j.ok ? done(j) : j.error ?? "Failed");
    if (j.ok && j.clubShare !== undefined) apply(j);
    setBusy(false);
  }

  async function loadClubs() {
    setBusy(true);
    const j = await call({ action: "club_list", state: workState });
    if (j.ok) setRows(j.rows);
    else setMsg(j.error ?? "Failed");
    setBusy(false);
  }

  function downloadCsv() {
    if (!rows) return;
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = ["club,region,email,status", ...rows.map((r) => [r.club, r.region, r.email, r.status].map(esc).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${workState.toLowerCase()}-clubs.csv`;
    a.click();
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    const csv = await f.text();
    await run({ action: "club_regions_import", csv, state: workState }, (j) =>
      `Regions set for ${j.updated} clubs. Skipped: ${j.blank} with no region, ${j.unknownRegion} with a region not on the list, ${j.unknownClub} club names not found.`
    );
    loadClubs();
  }

  const perRegion = (r: string) => (rows ? rows.filter((x) => x.region === r && x.status === "not yet").length : null);
  const toggle = (r: string) => setRegions((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));

  return (
    <div className="mt-10 flex max-w-2xl flex-col gap-4 border-t border-gray-200 pt-6 text-sm">
      <h2 className="text-base font-bold text-gray-800">Club invitations</h2>
      <p className="text-gray-600">
        Invites clubs in the states and regions you tick, so clubs hear from us where coaches already are. It stays off until you switch it on, and it
        shares the daily limit above: clubs get the percentage you choose and coaches get the rest. Each club contact is emailed once.
      </p>

      {counts && (
        <div className="rounded-lg border border-gray-200 bg-white p-3">
          <div>Ready to invite (ticked regions): <strong>{counts.clubsEligible}</strong></div>
          <div>Already invited: <strong>{counts.clubsSent}</strong></div>
          <div>
            Reminders: <strong>{counts.clubRemindersSent}</strong> sent · <strong>{counts.clubRemindersDue}</strong> due now · <strong>{counts.clubRemindersWaiting}</strong> not due yet
          </div>
          <div>Not yet given a region: <strong>{counts.clubsNoRegion}</strong>. These are never invited until a region is set.</div>
        </div>
      )}

      <InviteSection title="Where and how much" hint="Which states and regions get club emails, and what share of each day" open>
      <div className="flex flex-col gap-2">
        <span className="font-semibold text-gray-700">Choose where and how much</span>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>Send club invitations automatically</span>
        </label>
        <label className="flex items-center gap-2">
          <span>Share of each day for clubs</span>
          <input type="number" min={0} max={100} value={share} onChange={(e) => setShare(Number(e.target.value))} className="w-20 rounded border border-gray-300 px-2 py-1" />
          <span>% (coaches get the rest)</span>
        </label>
        <span className="text-xs text-gray-500">Tick a state to invite its clubs, then tick the regions you want. Regions of an unticked state are ignored.</span>
        {STATES.map((x) => {
          const on = states.includes(x.code);
          return (
            <div key={x.code} className={`rounded-lg border p-3 ${on ? "border-brand-navy bg-white" : "border-gray-200 bg-gray-50"}`}>
              <label className="flex items-center gap-2 font-semibold text-gray-800">
                <input type="checkbox" checked={on} onChange={() => setStates((cur) => (cur.includes(x.code) ? cur.filter((y) => y !== x.code) : [...cur, x.code]))} />
                <span>{x.label}</span>
              </label>
              <div className={`mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2 ${on ? "" : "opacity-50"}`}>
                {(REGIONS_BY_STATE[x.code] as readonly string[]).map((r) => (
                  <label key={r} className="flex items-center gap-2">
                    <input type="checkbox" disabled={!on} checked={regions.includes(r)} onChange={() => toggle(r)} />
                    <span>
                      {r}
                      {x.code === workState && perRegion(r) !== null && <span className="text-gray-500"> ({perRegion(r)} clubs to invite)</span>}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
        <button
          disabled={busy}
          onClick={() => run({ action: "club_settings", enabled, share, regions, states }, () => "Saved.")}
          className="w-fit rounded-lg bg-brand-navy px-3 py-1.5 font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          Save
        </button>
      </div>
      </InviteSection>

      <InviteSection title="Club list" hint="Load clubs, give each a region, add a contact by hand">
      <div className="flex flex-col gap-1">
        <span className="font-semibold text-gray-700">Give each club a region</span>
        <span className="text-xs text-gray-500">
          Download the list, fill in the region column using these exact names ({workRegions.join(", ")}), then upload it. Clubs left blank are not invited.
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <select value={workState} onChange={(e) => { setWorkState(e.target.value); setRows(null); }} className="rounded border border-gray-300 px-2 py-1.5">
            {STATES.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
          </select>
          <button onClick={loadClubs} disabled={busy} className="rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            {rows ? "Refresh clubs" : "Load clubs"}
          </button>
          <button onClick={downloadCsv} disabled={!rows} className="rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            Download CSV
          </button>
          <input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="font-semibold text-gray-700">Add or change a club contact by hand</span>
        <div className="flex flex-wrap items-center gap-2">
          <input type="text" value={addClub} onChange={(e) => setAddClub(e.target.value)} placeholder="Club name" className="w-56 rounded border border-gray-300 px-2 py-1" />
          <input type="email" value={addEmail} onChange={(e) => setAddEmail(e.target.value)} placeholder="secretary@club.com" className="w-56 rounded border border-gray-300 px-2 py-1" />
          <select value={addRegion} onChange={(e) => setAddRegion(e.target.value)} className="rounded border border-gray-300 px-2 py-1">
            <option value="">Region (keep existing)</option>
            {workRegions.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <button
            disabled={busy || !addClub.trim() || !addEmail.includes("@")}
            onClick={() =>
              run({ action: "club_add", state: workState, name: addClub, email: addEmail, region: addRegion, second: addSecond }, (j) =>
                `${j.second ? "Second contact added. " : ""}${j.created ? "New club created. " : j.replaced ? "Contact email replaced. " : "Contact added. "}${j.noRegion ? "It has no region yet, so it won't be invited until you set one. " : ""}${j.doNotContact ? "This club is marked do not contact. " : ""}`.trim() || "Saved."
              ).then(() => { setAddClub(""); setAddEmail(""); setAddRegion(""); setAddSecond(false); loadClubs(); })
            }
            className="rounded-lg bg-brand-navy px-3 py-1.5 font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            Save contact
          </button>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-700">
          <input type="checkbox" checked={addSecond} onChange={(e) => setAddSecond(e.target.checked)} />
          <span>Add as a <strong>second contact</strong> (keep the main one)</span>
        </label>
        <span className="text-xs text-gray-500">Finds the club by name or creates it. Without the tick, a new email replaces the main contact and the club can be invited at that address. A second contact is emailed and reminded separately, once each, if the club&apos;s region is ticked. &quot;No thanks&quot; from either person stops both.</span>
      </div>
      </InviteSection>

      <InviteSection title="Test emails and results" hint="Send yourself each version and compare how they perform">
      <div className="flex flex-col gap-1">
        <span className="font-semibold text-gray-700">Send a test to yourself</span>
        <button
          disabled={busy}
          onClick={() => run({ action: "club_test", variant: "A" }, (j) => `Version A test sent to ${j.to}.`)}
          className="w-fit rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Send club test (version A) to me
        </button>
        <button
          disabled={busy}
          onClick={() => run({ action: "club_test", variant: "B" }, (j) => `Version B test sent to ${j.to}.`)}
          className="w-fit rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Send club test (version B) to me
        </button>
        <button
          disabled={busy}
          onClick={() => run({ action: "club_test", variant: "C" }, (j) => `Version C test sent to ${j.to}.`)}
          className="w-fit rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Send club test (version C) to me
        </button>
        <button
          disabled={busy}
          onClick={() => run({ action: "club_reminder_test" }, (j) => `Club reminder test sent to ${j.to}.`)}
          className="w-fit rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Send club reminder test to me
        </button>
      </div>

      <div className="flex flex-col gap-1">
        <span className="font-semibold text-gray-700">Which email works better?</span>
        <span className="text-xs text-gray-500">
          Victorian clubs were split between version A (&quot;Have you filled all your coaching roles?&quot;) and version B (&quot;What is your time worth?&quot;). Every club not yet invited now gets version C
          (&quot;Unsure of the quality of coach you are about to interview?&quot;). A club always gets the same version, and every contact at a club sees the same one. Signed up means a person with that email or a vacancy under the club&apos;s name. Give it a couple of weeks and a few hundred sends before judging.
        </span>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const j = await call({ action: "club_ab_stats" });
            if (j.ok) setAb(j.stats);
            else setMsg(j.error ?? "Failed");
            setBusy(false);
          }}
          className="w-fit rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          {ab ? "Refresh results" : "Show results"}
        </button>
        {ab && (
          <table className="w-full max-w-md border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-gray-200 text-gray-500">
                <th className="py-1 pr-2">Version</th><th className="pr-2">Emailed</th><th className="pr-2">Signed up</th><th className="pr-2">Rate</th><th>No thanks</th>
              </tr>
            </thead>
            <tbody>
              {(["A", "B", "C"] as const).map((v) => (
                <tr key={v} className="border-b border-gray-100">
                  <td className="py-1 pr-2 font-semibold">{v === "A" ? "A (original)" : v === "B" ? "B (time worth)" : "C (quality of coach)"}</td>
                  <td className="pr-2">{ab[v].sent}</td>
                  <td className="pr-2">{ab[v].signedUp}</td>
                  <td className="pr-2">{ab[v].sent ? `${((ab[v].signedUp / ab[v].sent) * 100).toFixed(1)}%` : "-"}</td>
                  <td>{ab[v].optout}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      </InviteSection>

      <InviteSection title="Club no thanks" hint="Stop emailing a club contact">
      <div className="flex flex-col gap-1">
        <span className="font-semibold text-gray-700">A club replied &quot;no thanks&quot;</span>
        <div className="flex items-center gap-2">
          <input type="email" value={optout} onChange={(e) => setOptout(e.target.value)} placeholder="their@email.com" className="w-64 rounded border border-gray-300 px-2 py-1" />
          <button
            disabled={busy || !optout.includes("@")}
            onClick={() => run({ action: "club_optout", email: optout }, (j) => `${optout} will not be emailed.${j.confirmationSent ? " A confirmation email was sent." : ""}`).then(() => setOptout(""))}
            className="rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Never email
          </button>
        </div>
      </div>
      </InviteSection>

      {msg && <div className="rounded-lg bg-gray-50 p-3 text-gray-800">{msg}</div>}
    </div>
  );
}
