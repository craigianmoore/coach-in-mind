// The one-off coach invitation email, and helpers for the admin send tool.
export const INVITE_SUBJECT = "Have you found a coaching role for next season?";

// Default for how many emails (invitations, reminders and club invitations together) may go out in any rolling 24
// hours. The admin can change it on the Invites tab (platform_settings.invite_daily_limit). Sending is spread across
// the working day in small hourly batches, never all at once.
export const DEFAULT_DAILY_LIMIT = 150;
export const SEND_HOURS_PER_DAY = 9; // the hourly runs between 9am and 5pm Melbourne time
export const REMINDER_AFTER_DAYS = 4; // a reminder goes only to people who were invited at least this long ago
export const DEFAULT_CLUB_INVITE_STATES = ["VIC"]; // which states club invitations go to is a setting on the Invites tab

// How each state reads in "as a ___ football coach". Unknown or blank falls back to plain "football coach",
// so nobody is ever told they are from a state they are not.
const STATE_ADJECTIVE: Record<string, string> = {
  VIC: "Victorian",
  TAS: "Tasmanian",
  NSW: "New South Wales",
  NNSW: "Northern NSW",
  QLD: "Queensland",
  SA: "South Australian",
  WA: "Western Australian",
  ACT: "ACT",
  NT: "Northern Territory",
};

// Accepts a code (TAS) or a name (Tasmania, Tasmanian); returns the code, or null if not recognised.
export function normaliseState(v?: string | null): string | null {
  const t = (v ?? "").trim().toLowerCase();
  if (!t) return null;
  const aliases: Record<string, string> = {
    vic: "VIC", victoria: "VIC", victorian: "VIC",
    tas: "TAS", tasmania: "TAS", tasmanian: "TAS",
    nsw: "NSW", "new south wales": "NSW",
    nnsw: "NNSW", "northern nsw": "NNSW",
    qld: "QLD", queensland: "QLD",
    sa: "SA", "south australia": "SA", "south australian": "SA",
    wa: "WA", "western australia": "WA", "western australian": "WA",
    act: "ACT", "australian capital territory": "ACT",
    nt: "NT", "northern territory": "NT",
  };
  return aliases[t] ?? null;
}

export function inviteText(first: string, state?: string | null) {
  const hi = first ? `Hi ${first},` : "Hi there,";
  const adj = STATE_ADJECTIVE[state ?? ""];
  const who = adj ? `a ${adj} football coach` : "a football coach";
  return `${hi}

You’re receiving this one-off invitation because, as ${who}, you may be interested to hear about football coaching opportunities.

Have you found a coaching role for next season, or are you still looking?

If you're still looking, you're not alone. Finding your next club often comes down to chance: word of mouth, a post in a group, or applying and hoping. Finding a club shouldn't be a lottery. Skip the guesswork. Get introduced to a club that suits you.

Coach In Mind matches on fit instead. You tell us what you're looking for (role, age group, ability, competition level and area), clubs tell us what they need, and we match the two. If you're after a Ford, we won't send you to a Toyota showroom.

Is your club also looking for a coach? If so, pass this on to whoever runs it. A club's first introduction is free, and they can advertise a vacancy here: https://www.coachinmind.com.au/signup

Many of the best coaches had a mentor along the way. If you're not ready for one, that's fine. If you think you are, sign up and we'll connect you with one.

Founding coaches get a free credit while places last. Signing up and completing your profile doesn't start the clock or touch your credit; that only happens when you choose to activate.

Sign up here: https://www.coachinmind.com.au/signup

Our one-page flyer: https://www.coachinmind.com.au/coach-in-mind-flyer.pdf

This isn't a regular newsletter. If you'd rather not hear from us again, just reply "no thanks" and we'll remove you.`;
}

// Minimal CSV parser (handles quoted fields).
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export function firstNameOf(full: string) {
  const f = full.trim().split(/\s+/)[0] ?? "";
  if (!f) return "";
  return f === f.toLowerCase() || f === f.toUpperCase() ? f.charAt(0).toUpperCase() + f.slice(1).toLowerCase() : f;
}

// ---- "No thanks" confirmation (sent once, when an admin records someone's no thanks) ----
export const OPTOUT_SUBJECT = "You're off our list";
export function optoutConfirmText(kind: "coach" | "club") {
  const wish = kind === "club" ? "We wish you and your club all the best for the season ahead." : "We wish you all the best for the season ahead.";
  return `Hi there,

Thanks for letting us know. We've taken you off our list, so you won't hear from us again.

${wish} You know where we are if you change your mind.`;
}

// ---- Reminder and club emails ----
export const REMINDER_SUBJECT = "Still looking for a coaching position?";

// Sent once only, to people invited a few days earlier who have not signed up and have not said no thanks.
export function reminderText(first: string, state?: string | null) {
  const hi = first ? `Hi ${first},` : "Hi there,";
  return `${hi}

Just a quick follow-up to our note a few days ago, in case it got buried.

Are you still looking for a coaching position for next season? If so, finding a club shouldn't be a lottery. Skip the guesswork. Get introduced to a club that suits you.

You tell us what you're looking for (role, age group, ability, competition level and area), clubs tell us what they need, and we match the two. If you're after a Ford, we won't send you to a Toyota showroom.

Many of the best coaches had a mentor along the way. If you're not ready for one, that's fine. If you think you are, we can connect you with one.

Founding coaches get a free credit while places last, and completing your profile doesn't touch it.

Sign up here: https://www.coachinmind.com.au/signup

This is the only reminder we'll send. If you'd rather not hear from us again, just reply "no thanks" and we'll remove you.`;
}

// The club invitation has three versions. A is the original and B opens with "What is your time worth?"; both were split
// evenly (by club id) while the Victorian list went out. C opens with "Unsure of the quality of coach you are about to
// interview?" and is what every club not yet invited now gets. A club always gets one version, so every contact at it sees the same email.
export type ClubVariant = "A" | "B" | "C";
export const CLUB_INVITE_SUBJECT = "Have you filled all your coaching roles?"; // version A
export const CLUB_INVITE_SUBJECT_B = "What is your time worth?";
export const CLUB_INVITE_SUBJECT_C = "Unsure of the quality of coach you are about to interview?";
export const clubInviteSubject = (v: ClubVariant = "A") => (v === "C" ? CLUB_INVITE_SUBJECT_C : v === "B" ? CLUB_INVITE_SUBJECT_B : CLUB_INVITE_SUBJECT);

// Every new club invitation uses version C ("Unsure of the quality of coach..."). Older rows keep the A/B/C they were
// sent with, recorded in invite_variant, so the split-test results stay accurate.
async function variantForClub(_service: SupabaseClient, _clubId: string): Promise<ClubVariant> {
  return "C";
}

// Written in the "we" voice, signed by the standard Coach In Mind footer. Deliberately no mention of any
// governing body or Football Victoria.
export function clubInviteText(clubName: string, state?: string | null, variant: ClubVariant = "A") {
  const adj = STATE_ADJECTIVE[state ?? ""];
  const what = adj ? `a ${adj} football club` : "a football club";
  const club = clubName.trim() ? `${clubName.trim()} is ${what}` : `you run ${what}`;
  if (variant === "C") {
    return `Hi there,

You're receiving this one-off note because ${club}, and clubs often need to find coaches.

Unsure of the quality of coach you are about to interview?

Most clubs pick who to interview from a CV, a recommendation or whoever puts their hand up, and it's a gamble until the interview starts. Coach In Mind improves your chances that you get a better suited candidate to chat to.

Here's how: you tell us the role, age group, ability, competition level and area. At the same time, coaches tell us what they're looking for. We match on fit before we introduce anyone, so the coaches you talk to have already told us they want a role like yours.

Your first introduction is free, with no obligation. Setting up your account and vacancy doesn't use it. Setting up takes about five minutes.

Advertise a vacancy here: https://www.coachinmind.com.au/signup

This isn't a regular newsletter. If you'd rather not hear from us again, just reply "no thanks" and we'll remove you.`;
  }
  if (variant === "B") {
    return `Hi there,

You're receiving this one-off note because ${club}, and clubs often need to find coaches.

What is your time worth?

Most clubs find a coach the same way a corner shop finds staff: stick a "position vacant" sign in the window (or on the club Facebook page) and see who walks past. Then a volunteer spends their evenings reading replies, ringing around and hoping. Hiring a coach shouldn't be a lottery.

Coach In Mind does the sifting. You tell us the role, age group, ability, competition level and area. At the same time, coaches are telling us what they're looking for. We introduce you to a coach who suits your club's needs.

Have you filled all your coaching roles for next season? Setting up takes about five minutes, and your first introduction is free, with no obligation. Setting up your account and vacancy doesn't use it.

Advertise a vacancy here: https://www.coachinmind.com.au/signup

This isn't a regular newsletter. If you'd rather not hear from us again, just reply "no thanks" and we'll remove you.`;
  }
  return `Hi there,

You're receiving this one-off note because ${club}, and clubs often need to find coaches.

Have you filled all your coaching roles for next season?

If not, you're not alone. Most clubs find coaches through word of mouth, a social media post, or whoever puts their hand up, and it's hit and miss. Hiring a coach shouldn't be a lottery. Skip the guesswork. Get introduced to a coach who suits your club.

Coach In Mind matches on fit instead. You tell us the role, age group, ability, competition level and area, coaches tell us what they're looking for, and we match the two. If you're after a Ford, we won't send you to a Toyota showroom.

Your first introduction is free, with no obligation. Setting up your account and vacancy doesn't use it.

Advertise a vacancy here: https://www.coachinmind.com.au/signup

This isn't a regular newsletter. If you'd rather not hear from us again, just reply "no thanks" and we'll remove you.`;
}

export const CLUB_REMINDER_SUBJECT = "Quick follow-up: unsure of the quality of coach you'll interview?";

// Sent once only, to clubs invited a few days earlier that have not signed up and have not said no thanks.
export function clubReminderText(clubName: string) {
  const where = clubName.trim() ? ` at ${clubName.trim()}` : "";
  return `Hi there,

Just a quick follow-up to our note a few days ago, in case it got buried.

Unsure of the quality of coach you are about to interview? Coach In Mind improves your chances that you get a better suited candidate to chat to, because we match on fit before we introduce anyone.

Advertising a vacancy takes about five minutes. Tell us the role, age group, ability level and area, and we match you with coaches whose profiles fit. Nothing goes live until you activate it, and your first introduction is free, with no obligation.

Advertise a vacancy here: https://www.coachinmind.com.au/signup

This is the only reminder we'll send. If you'd rather not hear from us again, just reply "no thanks" and we'll remove you.`;
}

// ---- Round 2: a refreshed email to everyone who was invited, has not signed up and has not said no thanks ----
export const ROUND2_SUBJECT = "Sort your coaching role before Christmas";
export function round2Text(first: string) {
  const hi = first ? `Hi ${first},` : "Hi there,";
  return `${hi}

We wrote to you a little while ago about Coach In Mind. Here's an update: coaches are registered and looking for roles, and clubs are registered and looking for coaches. We're matching them now.

You tell us what you're looking for (role, age group, ability, competition level and area), clubs tell us what they need, and we introduce you to the clubs that suit you. Finding your next club shouldn't be a lottery.

Pre-season isn't far past the Christmas break. Complete your profile now and we can start introducing you to clubs before everyone switches off, so you can enjoy the break with your role sorted.

Sign up and complete your profile here: https://www.coachinmind.com.au/signup

Nothing goes live until you choose to activate, and **without a profile we can't match you with anyone.**

Why we're doing this: Coach In Mind wants to raise the standard of coach selection at clubs. Better selection keeps good coaches at their clubs, better-supported coaches run better sessions, and that's how players develop.

Is your club also looking for a coach? Pass this on to whoever runs it. A club's first introduction is free: https://www.coachinmind.com.au/signup

Founding coaches get a free credit while places last, and completing your profile doesn't touch it.

If you'd rather not hear from us again, just reply "no thanks" and we'll remove you.`;
}
export const CLUB_ROUND2_SUBJECT = "Sort your coaching roles before Christmas";
export function clubRound2Text(clubName: string) {
  const where = clubName.trim() ? ` at ${clubName.trim()}` : "";
  return `Hi there,

We wrote to you a little while ago about Coach In Mind. Here's an update: coaches are registered and looking for roles, and clubs are registered and looking for coaches. We're matching them now.

Still need a coach${where}? Unsure of the quality of coach you are about to interview? Coach In Mind improves your chances that you get a better suited candidate to chat to, because we match on fit before we introduce anyone. Pre-season isn't far past the Christmas break, and the best time to line up your coaching staff is before it. Tell us the role, age group, ability level, competition level and area (about five minutes). Nothing goes live until you activate it, and your club's first introduction is free.

Advertise a vacancy here, so your coach is sorted before Christmas: https://www.coachinmind.com.au/signup

Why we're doing this: Coach In Mind wants to raise the standard of coach selection at clubs. Better selection keeps good coaches at their clubs, better-supported coaches run better sessions, and that's how players develop.

If you'd rather not hear from us again, just reply "no thanks" and we'll remove you.`;
}

// ---- Sending (shared by the admin tool and the hourly cron) ----
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmailDetailed } from "./sendEmail";
import { fetchAll } from "@/lib/fetchAll";

type Settings = {
  autoSend: boolean;
  dailyLimit: number;
  remindersEnabled: boolean;
  clubEnabled: boolean;
  clubShare: number;
  clubRegions: string[];
  clubStates: string[];
};

async function loadSettings(service: SupabaseClient): Promise<Settings> {
  const cols = "invite_auto_send, invite_daily_limit, reminders_enabled, club_invite_enabled, club_invite_share, club_invite_regions";
  let { data, error } = await service.from("platform_settings").select(`${cols}, club_invite_states`).limit(1).maybeSingle();
  // If the club_invite_states migration hasn't been run yet, carry on without it (Victoria only) instead of failing.
  if (error) ({ data } = await service.from("platform_settings").select(cols).limit(1).maybeSingle());
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    autoSend: d.invite_auto_send === true,
    dailyLimit: typeof d.invite_daily_limit === "number" ? d.invite_daily_limit : DEFAULT_DAILY_LIMIT,
    remindersEnabled: d.reminders_enabled !== false,
    clubEnabled: d.club_invite_enabled === true,
    clubShare: typeof d.club_invite_share === "number" ? Math.max(0, Math.min(100, d.club_invite_share)) : 25,
    clubRegions: Array.isArray(d.club_invite_regions) ? (d.club_invite_regions as string[]) : [],
    clubStates: Array.isArray(d.club_invite_states) && d.club_invite_states.length ? (d.club_invite_states as string[]) : DEFAULT_CLUB_INVITE_STATES,
  };
}

export const perRunFor = (dailyLimit: number) => Math.max(1, Math.ceil(dailyLimit / SEND_HOURS_PER_DAY));

async function signedUpEmails(service: SupabaseClient): Promise<Set<string>> {
  const rows = await fetchAll<{ email: string | null }>((a, b) => service.from("people").select("email").order("id").range(a, b));
  return new Set(rows.map((r) => (r.email ?? "").trim().toLowerCase()));
}

type Candidate = { email: string; first_name: string | null; state: string | null };

// Invited at least REMINDER_AFTER_DAYS ago, not yet reminded, not signed up. Longest-waiting first.
// (Someone who signed up with a different email address than the one we invited can't be recognised.)
async function reminderCandidates(service: SupabaseClient): Promise<Candidate[]> {
  const cutoff = new Date(Date.now() - REMINDER_AFTER_DAYS * 86400_000).toISOString();
  const rows = await fetchAll<Candidate>((a, b) =>
    service
      .from("invite_recipients")
      .select("email, first_name, state")
      .eq("status", "sent")
      .is("reminder_sent_at", null)
      .lte("sent_at", cutoff)
      .order("sent_at", { ascending: true })
      .order("email", { ascending: true })
      .range(a, b)
  );
  if (rows.length === 0) return [];
  const signed = await signedUpEmails(service);
  return rows.filter((r) => !signed.has(r.email.trim().toLowerCase()));
}

// Victorian club contacts that can be invited now: in a region the admin has switched on, never contacted,
// not marked do-not-contact.
// A club's main contact lives in club_contacts (keyed by club_id); an optional second contact lives in
// club_extra_contacts (keyed by its own id). Both are emailed and reminded once each, separately.
type ClubTable = "club_contacts" | "club_extra_contacts";
const CLUB_TABLES: ClubTable[] = ["club_contacts", "club_extra_contacts"];
const keyCol = (t: ClubTable) => (t === "club_contacts" ? "club_id" : "id");

function eligibleClubQuery(service: SupabaseClient, select: string, opts: { head?: boolean } = {}, table: ClubTable = "club_contacts", states: string[] = DEFAULT_CLUB_INVITE_STATES) {
  return service
    .from(table)
    .select(select, opts.head ? { count: "exact", head: true } : undefined)
    .in("clubs.state", states)
    .eq("do_not_contact", false)
    .is("invite_sent_at", null)
    .is("contacted_at", null);
}

export async function inviteCounts(service: SupabaseClient) {
  // Counted by the database, never by reading rows back: Supabase silently returns at most 1000 rows per
  // request, which made these counts (and the 24-hour ceiling) wrong once the list passed 1000 people.
  const base = () => service.from("invite_recipients").select("*", { count: "exact", head: true });
  const count = async (build: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => {
    const { count: n } = await build(base());
    return n ?? 0;
  };
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const cutoff = new Date(Date.now() - REMINDER_AFTER_DAYS * 86400_000).toISOString();
  const st = await loadSettings(service);

  const clubCount = async (build: (q: any) => any) => {
    const rs = await Promise.all(CLUB_TABLES.map((tb) => build(eligibleClubQuery(service, `${keyCol(tb)}, clubs!inner(state, region)`, { head: true }, tb, st.clubStates))));
    return rs.reduce((s: number, r: { count: number | null }) => s + (r.count ?? 0), 0);
  };
  // Plain counts over both contact tables.
  const clubBoth = async (build: (q: any) => any) => {
    const rs = await Promise.all(CLUB_TABLES.map((tb) => build(service.from(tb).select("*", { count: "exact", head: true }))));
    return rs.reduce((s: number, r: { count: number | null }) => s + (r.count ?? 0), 0);
  };
  const [round2Due, clubRound2Due] = await Promise.all([round2Candidates(service), clubRound2Candidates(service)]);
  // Round 2 sends are counted too: in total, and in the last 24 hours (they count towards the daily limit).
  const [r2CoachSent, r2CoachLast24h, r2ClubSent, r2ClubLast24h] = await Promise.all([
    count((q) => q.not("round2_sent_at", "is", null)),
    count((q) => q.gt("round2_sent_at", since)),
    clubBoth((q) => q.not("round2_sent_at", "is", null)),
    clubBoth((q) => q.gt("round2_sent_at", since)),
  ]);
  const [pending, sent, failed, optout, sending, coachSentLast24h, remindersSent, remindersLast24h, remindersWaiting, due, clubsLast24h, clubsSent, clubsEligible, clubsNoRegion, clubRemindersDue, clubRemindersSent, clubRemindersLast24h, clubRemindersWaiting] =
    await Promise.all([
      count((q) => q.eq("status", "pending")),
      count((q) => q.eq("status", "sent")),
      count((q) => q.eq("status", "failed")),
      count((q) => q.eq("status", "optout")),
      count((q) => q.eq("status", "sending")),
      count((q) => q.eq("status", "sent").gt("sent_at", since)),
      count((q) => q.not("reminder_sent_at", "is", null)),
      count((q) => q.gt("reminder_sent_at", since)),
      count((q) => q.eq("status", "sent").is("reminder_sent_at", null).gt("sent_at", cutoff)),
      reminderCandidates(service),
      clubBoth((q) => q.gt("invite_sent_at", since)),
      clubBoth((q) => q.not("invite_sent_at", "is", null)),
      st.clubRegions.length ? clubCount((q) => q.in("clubs.region", st.clubRegions)) : Promise.resolve(0),
      clubCount((q) => q.is("clubs.region", null)),
      clubReminderCandidates(service),
      clubBoth((q) => q.not("reminder_sent_at", "is", null)),
      clubBoth((q) => q.gt("reminder_sent_at", since)),
      clubBoth((q) => q.not("invite_sent_at", "is", null).is("reminder_sent_at", null).gt("invite_sent_at", cutoff)),
    ]);
  return {
    pending,
    sent,
    failed,
    optout,
    sending,
    // Everything that has gone out in the last 24 hours counts towards the daily limit.
    sentLast24h: coachSentLast24h + remindersLast24h + clubsLast24h + clubRemindersLast24h + r2CoachLast24h + r2ClubLast24h,
    round2Sent: r2CoachSent + r2ClubSent,
    dailyCap: st.dailyLimit,
    perRun: perRunFor(st.dailyLimit),
    autoSend: st.autoSend,
    remindersEnabled: st.remindersEnabled,
    remindersDue: due.length,
    round2Due: round2Due.length,
    clubRound2Due: clubRound2Due.length,
    remindersWaiting,
    remindersSent,
    reminderAfterDays: REMINDER_AFTER_DAYS,
    clubEnabled: st.clubEnabled,
    clubShare: st.clubShare,
    clubRegions: st.clubRegions,
    clubStates: st.clubStates,
    clubsEligible,
    clubsSent,
    clubsNoRegion,
    clubRemindersDue: clubRemindersDue.length,
    clubRemindersSent,
    clubRemindersWaiting,
  };
}
type Counts = Awaited<ReturnType<typeof inviteCounts>>;
type BatchResult = { sent: number; failed: number; paused: boolean };
const NONE: BatchResult = { sent: 0, failed: 0, paused: false };
const pause = () => new Promise((res) => setTimeout(res, 600)); // stay under Resend's request rate limit

// Sends to the next `want` pending people, never past the daily limit, never twice to one person.
export async function sendInviteBatch(service: SupabaseClient, want: number, opts: { ignoreRollingCap?: boolean } = {}) {
  const c = await inviteCounts(service);
  const room = opts.ignoreRollingCap ? want : c.dailyCap - c.sentLast24h;
  if (room <= 0) return { sent: 0, failed: 0, paused: false, atCeiling: true, cappedByDailyCeiling: true, counts: c };
  const n = Math.min(want, room);
  const { data: next } = await service
    .from("invite_recipients")
    .select("email, first_name, state")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .order("email", { ascending: true })
    .limit(n);
  let sent = 0;
  let failed = 0;
  let paused = false;
  for (const r of next ?? []) {
    // Claim before sending so two runs can never email the same person twice.
    const { data: claimed } = await service
      .from("invite_recipients")
      .update({ status: "sending" })
      .eq("email", r.email)
      .eq("status", "pending")
      .select("email");
    if (!claimed || claimed.length === 0) continue;
    const res = await sendEmailDetailed({ to: r.email, subject: INVITE_SUBJECT, text: inviteText(r.first_name ?? "", r.state) }, { record: false });
    if (res.ok) {
      sent++;
      await service.from("invite_recipients").update({ status: "sent", sent_at: new Date().toISOString(), error: null }).eq("email", r.email);
    } else if (res.transient) {
      // Quota, rate limit or Resend trouble: put them back in the queue and stop this run. Nobody is lost.
      paused = true;
      await service.from("invite_recipients").update({ status: "pending", error: "Paused: Resend temporarily refused, will retry" }).eq("email", r.email);
      break;
    } else {
      failed++;
      await service.from("invite_recipients").update({ status: "failed", error: "Resend refused or errored" }).eq("email", r.email);
    }
    await pause();
  }
  return { sent, failed, paused, atCeiling: false, cappedByDailyCeiling: n < want, counts: await inviteCounts(service) };
}

// One reminder to each person who was invited a few days ago and hasn't signed up. Claimed before sending, so
// nobody is reminded twice.
export async function sendReminderBatch(service: SupabaseClient, n: number): Promise<BatchResult> {
  if (n <= 0) return NONE;
  const todo = (await reminderCandidates(service)).slice(0, n);
  let sent = 0;
  let failed = 0;
  let paused = false;
  for (const r of todo) {
    const { data: claimed } = await service
      .from("invite_recipients")
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq("email", r.email)
      .eq("status", "sent")
      .is("reminder_sent_at", null)
      .select("email");
    if (!claimed || claimed.length === 0) continue;
    const res = await sendEmailDetailed({ to: r.email, subject: REMINDER_SUBJECT, text: reminderText(r.first_name ?? "", r.state) }, { record: false });
    if (res.ok) sent++;
    else if (res.transient) {
      paused = true;
      await service.from("invite_recipients").update({ reminder_sent_at: null }).eq("email", r.email);
      break;
    } else {
      failed++; // stays marked so it is not retried every hour
      await service.from("invite_recipients").update({ error: "Reminder failed: Resend refused or errored" }).eq("email", r.email);
    }
    await pause();
  }
  return { sent, failed, paused };
}

type ClubReminderRow = { table: ClubTable; key: string; club_id: string; email: string; invite_sent_at: string; clubs: { name: string } };

// Club contacts (main or second) invited at least REMINDER_AFTER_DAYS ago, not yet reminded, not marked do-not-contact, and
// not already signed up (a person with the same email, or a vacancy under the club's name). Longest-waiting first.
async function clubReminderCandidates(service: SupabaseClient): Promise<ClubReminderRow[]> {
  const cutoff = new Date(Date.now() - REMINDER_AFTER_DAYS * 86400_000).toISOString();
  const groups = await Promise.all(
    CLUB_TABLES.map(async (tb) => {
      const rows = await fetchAll<{ club_id: string; id?: string; email: string; invite_sent_at: string; clubs: { name: string } }>((x, y) =>
        (service
          .from(tb)
          .select(tb === "club_contacts" ? "club_id, email, invite_sent_at, clubs!inner(name)" : "id, club_id, email, invite_sent_at, clubs!inner(name)")
          .not("invite_sent_at", "is", null)
          .is("reminder_sent_at", null)
          .eq("do_not_contact", false)
          .lte("invite_sent_at", cutoff)
          .order("invite_sent_at", { ascending: true })
          .order("club_id", { ascending: true })
          .range(x, y) as unknown) as PromiseLike<{ data: { club_id: string; id?: string; email: string; invite_sent_at: string; clubs: { name: string } }[] | null }>
      );
      return rows.map((r): ClubReminderRow => ({ table: tb, key: tb === "club_contacts" ? r.club_id : (r.id as string), club_id: r.club_id, email: r.email, invite_sent_at: r.invite_sent_at, clubs: r.clubs }));
    })
  );
  const rows = groups.flat().sort((p, q) => p.invite_sent_at.localeCompare(q.invite_sent_at));
  if (rows.length === 0) return [];
  const signed = await signedUpEmails(service);
  const vac = await fetchAll<{ club_name: string | null }>((x, y) =>
    service.from("club2coach_club_vacancies").select("club_name").is("deleted_at", null).order("id").range(x, y)
  );
  const hasVacancy = new Set(vac.map((v) => (v.club_name ?? "").trim().toLowerCase()).filter(Boolean));
  return rows.filter((r) => !signed.has(r.email.trim().toLowerCase()) && !hasVacancy.has((r.clubs?.name ?? "").trim().toLowerCase()));
}

// One reminder to each club invited a few days ago that hasn't signed up. Claimed before sending, so never twice.
export async function sendClubReminderBatch(service: SupabaseClient, n: number): Promise<BatchResult> {
  if (n <= 0) return NONE;
  const todo = (await clubReminderCandidates(service)).slice(0, n);
  let sent = 0;
  let failed = 0;
  let paused = false;
  for (const r of todo) {
    const { data: claimed } = await service
      .from(r.table)
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq(keyCol(r.table), r.key)
      .eq("do_not_contact", false)
      .is("reminder_sent_at", null)
      .select(keyCol(r.table));
    if (!claimed || claimed.length === 0) continue;
    const res = await sendEmailDetailed({ to: r.email, subject: CLUB_REMINDER_SUBJECT, text: clubReminderText(r.clubs?.name ?? "") }, { record: false });
    if (res.ok) sent++;
    else if (res.transient) {
      paused = true;
      await service.from(r.table).update({ reminder_sent_at: null }).eq(keyCol(r.table), r.key);
      break;
    } else {
      failed++; // stays marked so it is not retried every hour
      await service.from(r.table).update({ invite_error: "Reminder failed: Resend refused or errored" }).eq(keyCol(r.table), r.key);
    }
    await pause();
  }
  return { sent, failed, paused };
}

// Round 2: invited at least REMINDER_AFTER_DAYS ago (and, when reminders are on, already reminded), last contacted at
// least that long ago, not signed up, not opted out (status stays "sent"), not yet sent round 2.
async function round2Candidates(service: SupabaseClient): Promise<(Candidate & { sent_at: string })[]> {
  const st = await loadSettings(service);
  const cutoff = new Date(Date.now() - REMINDER_AFTER_DAYS * 86400_000).toISOString();
  const rows = await fetchAll<Candidate & { sent_at: string; reminder_sent_at: string | null }>((a, b) =>
    service
      .from("invite_recipients")
      .select("email, first_name, state, sent_at, reminder_sent_at")
      .eq("status", "sent")
      .is("round2_sent_at", null)
      .lte("sent_at", cutoff)
      .order("sent_at", { ascending: true })
      .order("email", { ascending: true })
      .range(a, b)
  );
  const signed = await signedUpEmails(service);
  return rows.filter((r) => {
    if (signed.has(r.email.trim().toLowerCase())) return false;
    if (st.remindersEnabled && !r.reminder_sent_at) return false;
    return !r.reminder_sent_at || r.reminder_sent_at <= cutoff;
  });
}

export async function sendRound2Batch(service: SupabaseClient, n: number): Promise<BatchResult> {
  if (n <= 0) return NONE;
  const todo = (await round2Candidates(service)).slice(0, n);
  let sent = 0, failed = 0, paused = false;
  for (const r of todo) {
    const { data: claimed } = await service
      .from("invite_recipients")
      .update({ round2_sent_at: new Date().toISOString() })
      .eq("email", r.email).eq("status", "sent").is("round2_sent_at", null).select("email");
    if (!claimed || claimed.length === 0) continue;
    const res = await sendEmailDetailed({ to: r.email, subject: ROUND2_SUBJECT, text: round2Text(r.first_name ?? "") }, { record: false });
    if (res.ok) sent++;
    else if (res.transient) {
      paused = true;
      await service.from("invite_recipients").update({ round2_sent_at: null }).eq("email", r.email);
      break;
    } else {
      failed++;
      await service.from("invite_recipients").update({ error: "Round 2 failed: Resend refused or errored" }).eq("email", r.email);
    }
    await pause();
  }
  return { sent, failed, paused };
}

async function clubRound2Candidates(service: SupabaseClient): Promise<ClubReminderRow[]> {
  const st = await loadSettings(service);
  const cutoff = new Date(Date.now() - REMINDER_AFTER_DAYS * 86400_000).toISOString();
  type R = { club_id: string; id?: string; email: string; invite_sent_at: string; reminder_sent_at: string | null; clubs: { name: string } };
  const groups = await Promise.all(
    CLUB_TABLES.map(async (tb) => {
      const rows = await fetchAll<R>((x, y) =>
        (service
          .from(tb)
          .select(tb === "club_contacts" ? "club_id, email, invite_sent_at, reminder_sent_at, clubs!inner(name)" : "id, club_id, email, invite_sent_at, reminder_sent_at, clubs!inner(name)")
          .not("invite_sent_at", "is", null)
          .is("round2_sent_at", null)
          .eq("do_not_contact", false)
          .lte("invite_sent_at", cutoff)
          .order("invite_sent_at", { ascending: true })
          .order("club_id", { ascending: true })
          .range(x, y) as unknown) as PromiseLike<{ data: R[] | null }>
      );
      return rows
        .filter((r) => (!st.remindersEnabled || r.reminder_sent_at) && (!r.reminder_sent_at || r.reminder_sent_at <= cutoff))
        .map((r): ClubReminderRow => ({ table: tb, key: tb === "club_contacts" ? r.club_id : (r.id as string), club_id: r.club_id, email: r.email, invite_sent_at: r.invite_sent_at, clubs: r.clubs }));
    })
  );
  const rows = groups.flat().sort((p, q) => p.invite_sent_at.localeCompare(q.invite_sent_at));
  if (rows.length === 0) return [];
  const signed = await signedUpEmails(service);
  const vac = await fetchAll<{ club_name: string | null }>((x, y) =>
    service.from("club2coach_club_vacancies").select("club_name").is("deleted_at", null).order("id").range(x, y)
  );
  const hasVacancy = new Set(vac.map((v) => (v.club_name ?? "").trim().toLowerCase()).filter(Boolean));
  return rows.filter((r) => !signed.has(r.email.trim().toLowerCase()) && !hasVacancy.has((r.clubs?.name ?? "").trim().toLowerCase()));
}

export async function sendClubRound2Batch(service: SupabaseClient, n: number): Promise<BatchResult> {
  if (n <= 0) return NONE;
  const todo = (await clubRound2Candidates(service)).slice(0, n);
  let sent = 0, failed = 0, paused = false;
  for (const r of todo) {
    const { data: claimed } = await service
      .from(r.table)
      .update({ round2_sent_at: new Date().toISOString() })
      .eq(keyCol(r.table), r.key).eq("do_not_contact", false).is("round2_sent_at", null).select(keyCol(r.table));
    if (!claimed || claimed.length === 0) continue;
    const res = await sendEmailDetailed({ to: r.email, subject: CLUB_ROUND2_SUBJECT, text: clubRound2Text(r.clubs?.name ?? "") }, { record: false });
    if (res.ok) sent++;
    else if (res.transient) {
      paused = true;
      await service.from(r.table).update({ round2_sent_at: null }).eq(keyCol(r.table), r.key);
      break;
    } else {
      failed++;
      await service.from(r.table).update({ invite_error: "Round 2 failed: Resend refused or errored" }).eq(keyCol(r.table), r.key);
    }
    await pause();
  }
  return { sent, failed, paused };
}

type ClubRow = { table: ClubTable; key: string; club_id: string; email: string; clubs: { name: string; state: string; region: string | null } };

// Invitations to Victorian club contacts (main first, then second contacts), only in the regions the admin has switched on.
export async function sendClubInviteBatch(service: SupabaseClient, n: number, regions: string[]): Promise<BatchResult> {
  if (n <= 0 || regions.length === 0) return NONE;
  const states = (await loadSettings(service)).clubStates;
  const todo: ClubRow[] = [];
  for (const tb of CLUB_TABLES) {
    const room = n - todo.length;
    if (room <= 0) break;
    const { data } = await eligibleClubQuery(service, `${keyCol(tb)}, club_id, email, clubs!inner(name, state, region)`, {}, tb, states)
      .in("clubs.region", regions)
      .order("club_id", { ascending: true })
      .limit(room);
    for (const r of (data ?? []) as unknown as { id?: string; club_id: string; email: string; clubs: ClubRow["clubs"] }[]) {
      todo.push({ table: tb, key: tb === "club_contacts" ? r.club_id : (r.id as string), club_id: r.club_id, email: r.email, clubs: r.clubs });
    }
  }
  let sent = 0;
  let failed = 0;
  let paused = false;
  for (const r of todo) {
    const { data: claimed } = await service
      .from(r.table)
      .update({ invite_sent_at: new Date().toISOString(), invite_variant: await variantForClub(service, r.club_id) })
      .eq(keyCol(r.table), r.key)
      .eq("do_not_contact", false)
      .is("invite_sent_at", null)
      .select(keyCol(r.table));
    if (!claimed || claimed.length === 0) continue;
    const variant = await variantForClub(service, r.club_id);
    const res = await sendEmailDetailed(
      { to: r.email, subject: clubInviteSubject(variant), text: clubInviteText(r.clubs.name, r.clubs.state, variant) },
      { record: false }
    );
    if (res.ok) {
      sent++;
      await service.from(r.table).update({ contacted_at: new Date().toISOString(), invite_error: null }).eq(keyCol(r.table), r.key);
    } else if (res.transient) {
      paused = true;
      await service.from(r.table).update({ invite_sent_at: null, invite_variant: null }).eq(keyCol(r.table), r.key);
      break;
    } else {
      failed++; // stays marked so it is not retried every hour
      await service.from(r.table).update({ invite_error: "Resend refused or errored" }).eq(keyCol(r.table), r.key);
    }
    await pause();
  }
  return { sent, failed, paused };
}

// One scheduled batch: clubs get their share (when switched on), the rest goes to coaches (half reminders, half new
// invitations, when both are available). If a group has nobody left to send to, its unused places go to the other.
export async function sendScheduledBatch(service: SupabaseClient, want: number) {
  const c = await inviteCounts(service);
  const room = c.dailyCap - c.sentLast24h;
  if (room <= 0) return { sent: 0, failed: 0, paused: false, atCeiling: true, counts: c };
  const n = Math.min(want, room);
  let sent = 0;
  let failed = 0;
  let paused = false;
  const add = (r: BatchResult) => {
    sent += r.sent;
    failed += r.failed;
    paused = paused || r.paused;
  };
  const used = () => sent + failed;
  if (c.clubEnabled && c.clubShare > 0) {
    // The club share is a mix too: up to half to club reminders that are due, the rest to new club invitations.
    const clubN = Math.round((n * c.clubShare) / 100);
    const rem = c.remindersEnabled ? await sendClubReminderBatch(service, Math.ceil(clubN / 2)) : NONE;
    add(rem);
    if (!rem.paused) add(await sendClubInviteBatch(service, clubN - rem.sent - rem.failed, c.clubRegions));
  }
  // The coach share is a mix: up to half goes to reminders that are due (when switched on), the rest to new invitations.
  // Reminders used to get only what new invitations left over, which in practice was nothing.
  if (!paused && c.remindersEnabled && n - used() > 0) add(await sendReminderBatch(service, Math.ceil((n - used()) / 2)));
  if (!paused && n - used() > 0) {
    const r = await sendInviteBatch(service, n - used(), { ignoreRollingCap: true });
    add({ sent: r.sent, failed: r.failed, paused: r.paused });
  }
  if (!paused && c.remindersEnabled && n - used() > 0) add(await sendReminderBatch(service, n - used()));
  if (!paused && c.remindersEnabled && c.clubEnabled && n - used() > 0) add(await sendClubReminderBatch(service, n - used()));
  // Round 2 (the refreshed email) fills any places left, so sending never goes quiet while people are still waiting.
  if (!paused && c.clubEnabled && n - used() > 0) add(await sendClubRound2Batch(service, Math.ceil((n - used()) / 2)));
  if (!paused && n - used() > 0) add(await sendRound2Batch(service, n - used()));
  if (!paused && c.clubEnabled && n - used() > 0) add(await sendClubRound2Batch(service, n - used()));
  if (!paused && c.clubEnabled && n - used() > 0) add(await sendClubInviteBatch(service, n - used(), c.clubRegions));
  return { sent, failed, paused, atCeiling: false, counts: await inviteCounts(service) };
}

export function melbourneHour(d = new Date()) {
  return Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", hour: "numeric", hour12: false }).format(d)) % 24;
}

const workLeft = (c: Counts) =>
  c.pending + (c.remindersEnabled ? c.remindersDue + c.clubRemindersDue : 0) + (c.clubEnabled ? c.clubsEligible + c.clubRound2Due : 0) + c.round2Due;
// Reminders still to become due (invited too recently) also keep automatic sending switched on.
const allDone = (c: Counts) => workLeft(c) === 0 && (!c.remindersEnabled || (c.remindersWaiting === 0 && c.clubRemindersWaiting === 0 && c.round2Due === 0));

// Automatic sending: each hourly run between 9am and 5pm Melbourne sends a small batch (the daily limit spread over
// the 9 runs), emails the admin inbox a daily summary at 5pm, an alert on any failure, and switches itself off with a
// note when everything is finished. Does nothing unless the switch on the Invites tab is on.
export async function runInviteAutoSend(
  service: SupabaseClient,
  notify: (subject: string, text: string) => Promise<unknown>
) {
  const before = await inviteCounts(service);
  if (!before.autoSend) return;
  const hour = melbourneHour();
  if (hour < 9 || hour > 17) return;
  let failed = 0;
  let counts = before;
  if (workLeft(before) > 0) {
    const r = await sendScheduledBatch(service, before.perRun);
    failed = r.failed;
    counts = r.counts;
    if (r.paused) {
      await notify("Invitation sending paused", `Resend temporarily refused an email. Nobody was lost: automatic sending will retry on the next hourly run.`);
    }
    if (failed > 0) {
      await notify("Invitation sending: some emails failed", `${failed} email${failed === 1 ? "" : "s"} failed to send in the latest run. Check your Resend logs. Automatic sending is still on.`);
    }
  }
  const summary = `${counts.pending} invitations waiting, ${counts.remindersEnabled ? `${counts.remindersDue} reminders due (${counts.remindersWaiting} more not yet due), ` : ""}${counts.clubEnabled ? `${counts.clubsEligible} clubs waiting, ` : ""}${counts.clubEnabled || counts.round2Due > 0 ? `${counts.round2Due} coaches and ${counts.clubRound2Due} clubs due the refreshed round 2 email (${counts.round2Sent} sent so far), ` : ""}${counts.failed} failed, ${counts.optout} marked no thanks.`;
  if (allDone(counts)) {
    await service.from("platform_settings").update({ invite_auto_send: false }).not("id", "is", null);
    await notify("Invitation mail-out finished", `Everything has been sent: ${counts.sent} invitations, ${counts.remindersSent} reminders and ${counts.clubsSent} club invitations in total. ${counts.failed} failed, ${counts.optout} marked no thanks. Automatic sending has switched itself off.`);
    return;
  }
  if (hour === 17) {
    await notify("Invitations: today's summary", `${counts.sentLast24h} emails sent in the last 24 hours (limit ${counts.dailyCap}). ${summary} Automatic sending continues tomorrow from 9am.`);
  }
}


// Split-test results for the club invitation: per version, how many contacts were emailed, how many of those clubs have
// since signed up (a person with the same email, or a vacancy under the club's name) and how many said "no thanks".
export async function clubVariantStats(service: SupabaseClient) {
  const out: Record<ClubVariant, { sent: number; signedUp: number; optout: number }> = { A: { sent: 0, signedUp: 0, optout: 0 }, B: { sent: 0, signedUp: 0, optout: 0 }, C: { sent: 0, signedUp: 0, optout: 0 } };
  const signed = await signedUpEmails(service);
  const vac = await fetchAll<{ club_name: string | null }>((x, y) =>
    service.from("club2coach_club_vacancies").select("club_name").is("deleted_at", null).order("id").range(x, y)
  );
  const hasVacancy = new Set(vac.map((v) => (v.club_name ?? "").trim().toLowerCase()).filter(Boolean));
  for (const tb of CLUB_TABLES) {
    const rows = await fetchAll<{ email: string; invite_variant: ClubVariant | null; do_not_contact: boolean; clubs: { name: string } | { name: string }[] }>((x, y) =>
      (service
        .from(tb)
        .select("email, invite_variant, do_not_contact, clubs!inner(name)")
        .not("invite_variant", "is", null)
        .not("invite_sent_at", "is", null)
        .order(keyCol(tb))
        .range(x, y) as unknown) as PromiseLike<{ data: { email: string; invite_variant: ClubVariant | null; do_not_contact: boolean; clubs: { name: string } | { name: string }[] }[] | null }>
    );
    for (const r of rows) {
      const v: ClubVariant = r.invite_variant === "C" ? "C" : r.invite_variant === "B" ? "B" : "A";
      const c = Array.isArray(r.clubs) ? r.clubs[0] : r.clubs;
      out[v].sent++;
      if (signed.has(r.email.trim().toLowerCase()) || hasVacancy.has((c?.name ?? "").trim().toLowerCase())) out[v].signedUp++;
      if (r.do_not_contact) out[v].optout++;
    }
  }
  return out;
}
