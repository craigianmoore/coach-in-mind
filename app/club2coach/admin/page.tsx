"use client";

import EmailFailureBanner from "@/components/EmailFailureBanner";
import InvitationsPanel from "@/components/InvitationsPanel";
import ClubInvitationsPanel from "@/components/ClubInvitationsPanel";
import ClubPostcodePanel from "@/components/ClubPostcodePanel";
import AdminGuidePanel from "@/components/AdminGuidePanel";
import dynamic from "next/dynamic";
// The map needs the browser (Leaflet), so it is loaded only on the client, only when the tab is opened.
const HotSpotMapPanel = dynamic(() => import("@/components/HotSpotMapPanel"), { ssr: false });
import AnnouncementsPanel from "@/components/AnnouncementsPanel";
import { fetchAll } from "@/lib/fetchAll";
import { introCapFor, COACH_ACTIVE_DAYS, isActivated } from "@/lib/coachPool";
import { notifyMatches } from "@/lib/notify";
import { useEffect, useState } from "react";
import PinGate from "@/components/PinGate";
import AdminOverview from "@/components/AdminOverview";
import AdminToDo from "@/components/AdminToDo";
import EmptyState from "@/components/EmptyState";
import { createClient } from "@/lib/supabase/client";
import { scoreClub2CoachMatch, type Club2CoachScoreBreakdown } from "@/lib/scoring";
import { useTabActivity, maxTime } from "@/lib/useTabActivity";
import OtherProductLink from "@/components/OtherProductLink";
import QrCodeButton from "@/components/QrCodeButton";
import { copyShareBlurbToClipboard, shareJoinByText, shareFlyer } from "@/lib/shareBlurb";
import { CLUB2COACH_COACH_PACKAGES, clubEntitlement, clubPackagesNow, clubPeakTopupPrice, PEAK_CONVERTED_INTROS, STATE_LABELS } from "@/lib/constants";
import type {
  Club2CoachCoachListing,
  Club2CoachClubVacancy,
  Club2CoachWeights,
  Club2CoachShare,
  Person,
  AdminSettings,
  SupportQuery,
  Coach2MentorCoachListing,
  Coach2MentorMentorListing,
  Coach2MentorRequest,
  Payment,
} from "@/types/database";

type Tab = "unpaid" | "overview" | "matches" | "weighting" | "listings" | "clubs" | "promos" | "admins" | "support" | "people" | "payments" | "invites" | "announcements" | "map" | "guide";

interface ClubContactRow {
  id: string;
  name: string;
  state: string;
  email: string | null;
  source: string | null;
  confidence: string | null;
  contacted_at: string | null;
  do_not_contact: boolean;
  // Optional second contact (club_extra_contacts): emailed and reminded separately from the main one.
  email2?: string | null;
  email2_id?: string | null;
  email2_invited?: boolean;
  // Activity pills: only present when the club has advertised at least one role.
  activity?: { roles: number; paid: number; matched: number; filled: number };
}

// Free-mail domains — a club volunteer signing up with one of these isn't
// "wrong", but it can't be checked against the club's own domain.
const FREE_MAIL_DOMAINS = new Set([
  "gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "yahoo.com.au", "bigpond.com",
  "bigpond.net.au", "live.com.au", "live.com", "icloud.com", "optusnet.com.au", "hotmail.com.au", "protonmail.com",
]);

// Loose club-name key: lowercase, "&" -> "and", punctuation dropped, and
// generic words (fc / sc / football club / soccer club / junior etc.)
// stripped, so "Berwick City Soccer Club" and "Berwick City SC" line up.
function clubKey(name: string) {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["fc", "sc", "jfc", "jsc", "afc", "football", "soccer", "club", "inc", "the"].includes(w))
    .join(" ");
}

function emailDomain(e: string | null | undefined) {
  return (e ?? "").split("@")[1]?.trim().toLowerCase() ?? "";
}

// Minimal local shape for the new platform_settings singleton table —
// not part of types/database.ts yet, since it's the first thing this
// session added that isn't a per-listing or per-product row.
interface PlatformSettings {
  stripe_payments_enabled: boolean;
  distance_matching_enabled?: boolean;
}

interface AdminPinRow {
  id: string;
  label: string | null;
  created_at: string;
  is_master: boolean;
}

function Club2CoachAdmin() {
  const supabase = createClient();
  const [postcodeConflicts, setPostcodeConflicts] = useState(0);
  useEffect(() => {
    supabase.from("club_postcode_conflicts").select("club_id").then(({ data }) => setPostcodeConflicts(new Set((data ?? []).map((r) => r.club_id)).size));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [tab, setTab] = useState<Tab>("overview");

  const [coachListings, setCoachListings] = useState<Club2CoachCoachListing[]>([]);
  const [vacancies, setVacancies] = useState<Club2CoachClubVacancy[]>([]);
  const [people, setPeople] = useState<Record<string, Person>>({});
  const [payments, setPayments] = useState<Payment[]>([]);
  const [shares, setShares] = useState<Club2CoachShare[]>([]);
  // Coach2Mentor's own listings/requests — loaded here too (read-only,
  // this page never writes them) purely so the People tab below can
  // show a person's full activity across BOTH products, not just
  // whichever one they signed up under. people is one shared table.
  const [c2mCoachListings, setC2mCoachListings] = useState<Coach2MentorCoachListing[]>([]);
  const [c2mMentorListings, setC2mMentorListings] = useState<Coach2MentorMentorListing[]>([]);
  const [c2mRequests, setC2mRequests] = useState<Coach2MentorRequest[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<string | null>(null);
  const [showAddClub, setShowAddClub] = useState(false);
  const [newClub, setNewClub] = useState({ name: "", state: "VIC", email: "" });
  const [editingEmailId, setEditingEmailId] = useState<string | null>(null);
  const [draftEmail, setDraftEmail] = useState("");
  const [editing2Id, setEditing2Id] = useState<string | null>(null);
  const [draft2, setDraft2] = useState("");

  const [adminPins, setAdminPins] = useState<AdminPinRow[]>([]);
  const [newPin, setNewPin] = useState("");
  const [newPinLabel, setNewPinLabel] = useState("");
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [editingLabelValue, setEditingLabelValue] = useState("");
  // Whether THIS logged-in session was itself granted via a master
  // PIN — determines whether the Admins tab shows management controls
  // (add/edit/revoke/reset) or a read-only list.
  const [isMasterSession, setIsMasterSession] = useState(false);
  // Set when a periodic check finds this session has been ended —
  // either it simply expired, or a master PIN logged in elsewhere and
  // force-ended every other active admin session, this one included.
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  // Clubs tab — the clubs table joined with admin-only club_contacts.
  const [clubRows, setClubRows] = useState<ClubContactRow[]>([]);
  const [clubSearch, setClubSearch] = useState("");
  const [clubStateFilter, setClubStateFilter] = useState("all");
  const [clubEmailFilter, setClubEmailFilter] = useState<"all" | "with" | "without" | "uncontacted">("all");
  const [clubConfFilter, setClubConfFilter] = useState<"all" | "high" | "medium">("all");
  const [copiedAllEmails, setCopiedAllEmails] = useState(false);
  // Promos tab — free-first claims and referral rewards (read-only audit).
  const [freeClaims, setFreeClaims] = useState<{ key: string; listing_table: string; claimed_at: string }[]>([]);
  const [rewards, setRewards] = useState<
    { id: string; referrer_person_id: string; referee_person_id: string; credits: number; status: string; reason: string | null; created_at: string }[]
  >([]);
  const [copiedClubId, setCopiedClubId] = useState<string | null>(null);

  // Copies a ready-to-paste email blurb introducing Coach In Mind — logo,
  // a short overview, the homepage link, and a sign-off — for passing on
  // to a club, coach, or mentor who's asked about the service. Not tied
  // to any specific listing; see lib/shareBlurb.ts for the actual copy.
  async function shareFlyerLink() {
    const r = await shareFlyer(window.location.origin);
    if (r === "copied") {
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    }
  }

  async function shareByText() {
    const r = await shareJoinByText(window.location.origin);
    if (r === "copied") {
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    }
  }

  async function copyShareLink() {
    await copyShareBlurbToClipboard(window.location.origin);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2000);
  }

  const [supportQueries, setSupportQueries] = useState<SupportQuery[]>([]);

  const [supportFilter, setSupportFilter] = useState<"open" | "resolved" | "all">("open");
  const [peopleFilter, setPeopleFilter] = useState<"all" | "coach" | "club" | "mentor" | "none" | "deleted">("all");
  const [listingsPaidFilter, setListingsPaidFilter] = useState<"all" | "paid" | "unpaid">("all");
  const [listingsDeletedFilter, setListingsDeletedFilter] = useState<"active" | "all">("active");
  const [matchesFilter, setMatchesFilter] = useState<"all" | "unshared" | "shared">("all");
  const [matchesClubFilter, setMatchesClubFilter] = useState<string>("all");
  const [matchesStateFilter, setMatchesStateFilter] = useState<string>("all");
  // Which vacancy cards have their per-vacancy weighting override expanded
  // — admin-only, quiet tool, so it stays collapsed by default.
  const [expandedWeighting, setExpandedWeighting] = useState<Set<string>>(new Set());
  const [vacancyPackage, setVacancyPackage] = useState<Record<string, number>>({});
  const [vacancyAmount, setVacancyAmount] = useState<Record<string, string>>({});
  const [coachPackage, setCoachPackage] = useState<Record<string, number>>({});
  const [coachAmount, setCoachAmount] = useState<Record<string, string>>({});
  const [topupAmount, setTopupAmount] = useState<Record<string, string>>({});
  const [autoMatching, setAutoMatching] = useState(false);
  const [expandedPersonId, setExpandedPersonId] = useState<string | null>(null);

  useEffect(() => {
    loadAll();
    // Poll for "has my session been superseded" independently of
    // whatever tab is open — a master login should notify you even
    // if you're sitting on the Matches tab, not just the Admins tab.
    checkSession();
    const interval = setInterval(checkSession, 30_000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadSupportQueries() {
    const { data } = await supabase
      .from("support_queries")
      .select("*")
      .order("created_at", { ascending: false });
    setSupportQueries((data as SupportQuery[]) ?? []);
  }

  async function loadAll() {
    setLoading(true);
    // support_queries is loaded here too — not just lazily on tab
    // click — so the "Support (N)" badge count is correct the moment
    // the page loads, not just after you've already opened that tab.
    const [
      { data: cl },
      { data: cv },
      { data: ppl },
      { data: sh },
      { data: st },
      { data: sq },
      { data: ps },
      { data: c2mcl },
      { data: c2mml },
      { data: c2mrq },
      { data: pay },
    ] = await Promise.all([
      supabase.from("club2coach_coach_listings").select("*"),
      supabase.from("club2coach_club_vacancies").select("*"),
      supabase.from("people").select("*"),
      supabase.from("club2coach_shares").select("*"),
      supabase.from("admin_settings").select("*").eq("product", "club2coach").maybeSingle(),
      supabase.from("support_queries").select("*").order("created_at", { ascending: false }),
      supabase.from("platform_settings").select("*").maybeSingle(),
      supabase.from("coach2mentor_coach_listings").select("*"),
      supabase.from("coach2mentor_mentor_listings").select("*"),
      supabase.from("coach2mentor_requests").select("*"),
      supabase.from("payments").select("*").order("created_at", { ascending: false }),
    ]);
    setPayments((pay as Payment[]) ?? []);

    setCoachListings((cl as Club2CoachCoachListing[]) ?? []);
    setVacancies((cv as Club2CoachClubVacancy[]) ?? []);
    const peopleMap: Record<string, Person> = {};
    ((ppl as Person[]) ?? []).forEach((p) => (peopleMap[p.id] = p));
    setPeople(peopleMap);
    setShares((sh as Club2CoachShare[]) ?? []);
    setSettings(st as AdminSettings | null);
    setSupportQueries((sq as SupportQuery[]) ?? []);
    setC2mCoachListings((c2mcl as Coach2MentorCoachListing[]) ?? []);
    setC2mMentorListings((c2mml as Coach2MentorMentorListing[]) ?? []);
    setC2mRequests((c2mrq as Coach2MentorRequest[]) ?? []);
    // stripe_payments_enabled defaults to true if the row's somehow
    // missing (e.g. the migration hasn't run yet) — fail open to "on"
    // rather than silently disabling card payments platform-wide.
    setPlatformSettings((ps as PlatformSettings | null) ?? { stripe_payments_enabled: true });
    loadClubContacts();
    setLoading(false);
  }

  async function loadAdminPins() {
    const { data } = await supabase.rpc("list_admin_pins");
    setAdminPins((data as AdminPinRow[]) ?? []);
  }

  async function loadIsMasterSession() {
    const { data } = await supabase.rpc("am_i_master_admin");
    setIsMasterSession(Boolean(data));
  }

  // Central "is my session still valid" check. refresh_admin_session()
  // now returns 'ok' | 'expired' | 'superseded_by_master:<label>'
  // instead of nothing, so a kicked-out admin gets told WHY the next
  // time this runs — up to 30s after it happens, not just the next
  // time an action they take happens to fail against RLS.
  async function checkSession() {
    const { data } = await supabase.rpc("refresh_admin_session");
    const result = data as string | null;
    if (result === "expired") {
      setSessionNotice("Your admin session has expired. Refresh the page and re-enter your PIN to continue.");
    } else if (result && result.startsWith("superseded_by_master:")) {
      const who = result.split(":").slice(1).join(":") || "another admin";
      setSessionNotice(
        `You've been logged out — ${who} just logged in with the master PIN, which immediately ends every other active admin session. Refresh the page and re-enter your PIN to continue.`
      );
    }
  }

  async function loadClubContacts() {
    const [cl, cc, vac, shr, ex] = await Promise.all([
      fetchAll<{ id: string; name: string; state: string }>((a, b) =>
        supabase.from("clubs").select("id,name,state").order("name", { ascending: true }).order("id").range(a, b),
      ),
      fetchAll<any>((a, b) =>
        supabase.from("club_contacts").select("club_id,email,source,confidence,contacted_at,do_not_contact").order("club_id").range(a, b),
      ),
      fetchAll<{ id: string; club_id: string | null; paid: boolean; status: string }>((a, b) =>
        supabase.from("club2coach_club_vacancies").select("id,club_id,paid,status").is("deleted_at", null).neq("status", "superseded").order("id").range(a, b),
      ),
      fetchAll<{ club_vacancy_id: string }>((a, b) =>
        supabase.from("club2coach_shares").select("club_vacancy_id,id").eq("status", "approved").order("id").range(a, b),
      ),
      fetchAll<{ id: string; club_id: string; email: string; invite_sent_at: string | null }>((a, b) =>
        supabase.from("club_extra_contacts").select("id,club_id,email,invite_sent_at").order("id").range(a, b),
      ),
    ]);
    const extraByClub = new Map<string, { id: string; email: string; invite_sent_at: string | null }>();
    ((ex as { id: string; club_id: string; email: string; invite_sent_at: string | null }[]) ?? []).forEach((x) => extraByClub.set(x.club_id, x));
    // Per-club activity from the vacancies each club advertised (linked through club_id).
    const matchesByVacancy = new Map<string, number>();
    ((shr as { club_vacancy_id: string }[]) ?? []).forEach((x) => matchesByVacancy.set(x.club_vacancy_id, (matchesByVacancy.get(x.club_vacancy_id) ?? 0) + 1));
    const activityByClub = new Map<string, { roles: number; paid: number; matched: number; filled: number }>();
    ((vac as { id: string; club_id: string | null; paid: boolean; status: string }[]) ?? []).forEach((v) => {
      if (!v.club_id) return;
      const a = activityByClub.get(v.club_id) ?? { roles: 0, paid: 0, matched: 0, filled: 0 };
      a.roles += 1;
      if (v.paid && v.status !== "refunded") a.paid += 1;
      a.matched += matchesByVacancy.get(v.id) ?? 0;
      if (v.status === "filled") a.filled += 1;
      activityByClub.set(v.club_id, a);
    });
    const byClub = new Map<string, Omit<ClubContactRow, "id" | "name" | "state"> & { club_id: string }>();
    ((cc as (Omit<ClubContactRow, "id" | "name" | "state"> & { club_id: string })[]) ?? []).forEach((c) =>
      byClub.set(c.club_id, c)
    );
    setClubRows(
      ((cl as { id: string; name: string; state: string }[]) ?? []).map((c) => {
        const k = byClub.get(c.id);
        return {
          ...c,
          email: k?.email ?? null,
          source: k?.source ?? null,
          confidence: k?.confidence ?? null,
          contacted_at: k?.contacted_at ?? null,
          do_not_contact: k?.do_not_contact ?? false,
          email2: extraByClub.get(c.id)?.email ?? null,
          email2_id: extraByClub.get(c.id)?.id ?? null,
          email2_invited: !!extraByClub.get(c.id)?.invite_sent_at,
          activity: activityByClub.get(c.id),
        };
      })
    );
  }

  async function updateClubContact(c: ClubContactRow, patch: { contacted_at?: string | null; do_not_contact?: boolean }) {
    const { error } = await supabase.from("club_contacts").update(patch).eq("club_id", c.id);
    if (!error) await supabase.from("club_extra_contacts").update(patch).eq("club_id", c.id); // second contacts follow the club
    if (error) {
      setStatus(`Couldn't update ${c.name}: ${error.message}`);
      return;
    }
    setClubRows((rows) => rows.map((r) => (r.id === c.id ? { ...r, ...patch } : r)));
  }

  async function addClub() {
    const name = newClub.name.trim();
    const email = newClub.email.trim().toLowerCase();
    if (!name) {
      setStatus("Enter a club name.");
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus("That doesn't look like a valid email address.");
      return;
    }
    const { data, error } = await supabase
      .from("clubs")
      .insert({ name, state: newClub.state })
      .select("id,name,state")
      .single();
    if (error || !data) {
      setStatus(
        error?.message.includes("duplicate")
          ? `${name} (${newClub.state}) is already in the list — search for it.`
          : `Couldn't add club: ${error?.message ?? "unknown error"}`
      );
      return;
    }
    if (email) {
      const { error: e2 } = await supabase
        .from("club_contacts")
        .insert({ club_id: data.id, email, source: "manual", confidence: "high" });
      if (e2) setStatus(`Club added, but the email failed: ${e2.message}`);
    }
    setClubRows((rows) =>
      [...rows, { ...data, email: email || null, source: email ? "manual" : null, confidence: email ? "high" : null, contacted_at: null, do_not_contact: false }].sort((a, b) =>
        a.name.localeCompare(b.name)
      )
    );
    setNewClub({ name: "", state: newClub.state, email: "" });
    setShowAddClub(false);
    setStatus(`Added ${name}.`);
  }

  async function deleteClub(c: ClubContactRow) {
    if (!window.confirm(`Delete ${c.name} (${c.state})? This also removes its saved email. Clubs that already have vacancies can't be deleted.`)) return;
    supabase.rpc("refresh_admin_session");
    const { error, count } = await supabase.from("clubs").delete({ count: "exact" }).eq("id", c.id);
    if (error) {
      setStatus(
        error.message.includes("foreign key")
          ? `${c.name} can't be deleted — it has vacancies linked to it.`
          : `Couldn't delete ${c.name}: ${error.message}`
      );
      return;
    }
    if (!count) {
      setStatus("Nothing was deleted — run the delete-clubs SQL step first.");
      return;
    }
    setClubRows((rows) => rows.filter((r) => r.id !== c.id));
    setStatus(`Deleted ${c.name}.`);
  }

  async function saveSecondContact(c: ClubContactRow) {
    const email = draft2.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus("That doesn't look like a valid email address.");
      return;
    }
    if (email === (c.email ?? "").toLowerCase()) {
      setStatus("That is already the main contact.");
      return;
    }
    // Editing replaces the old second contact (a changed address is a new person, so it starts un-emailed).
    if (c.email2_id) await supabase.from("club_extra_contacts").delete().eq("id", c.email2_id);
    const { data, error } = await supabase
      .from("club_extra_contacts")
      .insert({ club_id: c.id, email, source: "manual", do_not_contact: c.do_not_contact })
      .select("id")
      .single();
    if (error || !data) {
      setStatus(`Couldn't save the second contact for ${c.name}: ${error?.message ?? "unknown error"}`);
      return;
    }
    setClubRows((rows) => rows.map((r) => (r.id === c.id ? { ...r, email2: email, email2_id: data.id, email2_invited: false } : r)));
    setEditing2Id(null);
    setDraft2("");
    setStatus(`Saved second contact for ${c.name}.`);
  }

  async function removeSecondContact(c: ClubContactRow) {
    if (!c.email2_id || !window.confirm(`Remove ${c.name}'s second contact (${c.email2})?`)) return;
    const { error } = await supabase.from("club_extra_contacts").delete().eq("id", c.email2_id);
    if (error) {
      setStatus(`Couldn't remove it: ${error.message}`);
      return;
    }
    setClubRows((rows) => rows.map((r) => (r.id === c.id ? { ...r, email2: null, email2_id: null, email2_invited: false } : r)));
    setStatus(`Removed ${c.name}'s second contact.`);
  }

  async function saveClubEmail(c: ClubContactRow) {
    const email = draftEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus("That doesn't look like a valid email address.");
      return;
    }
    const { error } = await supabase
      .from("club_contacts")
      .upsert({ club_id: c.id, email, source: "manual", confidence: "high" }, { onConflict: "club_id" });
    if (error) {
      setStatus(`Couldn't save email for ${c.name}: ${error.message}`);
      return;
    }
    setClubRows((rows) =>
      rows.map((r) => (r.id === c.id ? { ...r, email, source: "manual", confidence: "high" } : r))
    );
    setEditingEmailId(null);
    setDraftEmail("");
    setStatus(`Saved email for ${c.name}.`);
  }

  async function copyClubEmail(c: ClubContactRow) {
    if (!c.email) return;
    try {
      await navigator.clipboard.writeText(c.email);
    } catch {
      window.prompt("Copy this email:", c.email);
    }
    setCopiedClubId(c.id);
    setTimeout(() => setCopiedClubId((cur) => (cur === c.id ? null : cur)), 1500);
  }

  // Contact line shown on vacancy cards: the club's email on file, a copy
  // button, and a check of the poster's sign-up email domain against it.
  function renderClubContact(v: Club2CoachClubVacancy) {
    // Exact name first; then the loose key; then, only if it's unambiguous,
    // one key containing the other (e.g. "Altona Magic" vs "Altona Magic SC").
    const key = clubKey(v.club_name);
    const c =
      clubRows.find((r) => r.name === v.club_name) ??
      clubRows.find((r) => clubKey(r.name) === key) ??
      (() => {
        const hits = key.length >= 6 ? clubRows.filter((r) => { const k = clubKey(r.name); return k.includes(key) || key.includes(k); }) : [];
        return hits.length === 1 ? hits[0] : undefined;
      })();
    if (!c || !c.email) {
      return <p className="text-xs italic text-gray-400">No club email on file</p>;
    }
    const posterEmail = people[v.person_id]?.email;
    const pd = emailDomain(posterEmail);
    const cd = emailDomain(c.email);
    let check: { label: string; cls: string; title: string } | null = null;
    if (pd && cd) {
      if (pd === cd) check = { label: "Sign-up email matches club", cls: "bg-green-100 text-green-800", title: `${posterEmail} is on the club's own domain` };
      else if (FREE_MAIL_DOMAINS.has(pd) || FREE_MAIL_DOMAINS.has(cd))
        check = { label: "Personal email – can't verify", cls: "bg-gray-100 text-gray-600", title: `Poster signed up with ${posterEmail}; club's email on file is ${c.email}` };
      else check = { label: "Domain differs – check", cls: "bg-amber-100 text-amber-800", title: `Poster signed up with ${posterEmail}; club's email on file is ${c.email}` };
    }
    return (
      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-600">
        <span>{c.email}</span>
        {c.do_not_contact ? (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">Do not contact</span>
        ) : (
          <button
            type="button"
            onClick={() => copyClubEmail(c)}
            className="rounded border border-gray-300 px-2 py-0.5 text-[10px] font-semibold text-gray-600 hover:bg-gray-50"
          >
            {copiedClubId === c.id ? "Copied!" : "Copy email"}
          </button>
        )}
        {check && (
          <span title={check.title} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${check.cls}`}>
            {check.label}
          </span>
        )}
      </p>
    );
  }

  async function loadPromos() {
    const [{ data: fc }, { data: rw }] = await Promise.all([
      supabase.from("free_first_claims").select("key,listing_table,claimed_at").order("claimed_at", { ascending: false }),
      supabase.from("referral_rewards").select("*").order("created_at", { ascending: false }),
    ]);
    setFreeClaims((fc as typeof freeClaims) ?? []);
    setRewards((rw as typeof rewards) ?? []);
  }

  useEffect(() => {
    if (tab === "promos") loadPromos();
    if (tab === "clubs") loadClubContacts();
    if (tab === "admins") {
      loadAdminPins();
      loadIsMasterSession();
    }
    // People tab's per-row Delete button is master-only too, so it
    // needs the same check.
    if (tab === "people") loadIsMasterSession();
    if (tab === "matches" && weights) runAutoMatchSweep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  async function markQueryResolved(id: string) {
    supabase.rpc("refresh_admin_session");
    await supabase.from("support_queries").update({ status: "resolved" }).eq("id", id);
    await loadSupportQueries();
  }

  async function confirmTopup(id: string, requested: number) {
    supabase.rpc("refresh_admin_session");
    setStatus(null);
    const amount = Number(topupAmount[id] ?? CLUB2COACH_COACH_PACKAGES[requested]);
    const { error } = await supabase.rpc("confirm_club2coach_coach_topup", {
      target_listing_id: id,
      amount,
      additional_introductions: requested,
    });
    if (error) {
      setStatus(error.message);
      return;
    }
    setStatus(`Top-up confirmed — ${requested} more introduction${requested === 1 ? "" : "s"} added.`);
    await loadAll();
  }

  async function markCoachPaid(id: string) {
    supabase.rpc("refresh_admin_session"); // keep the idle-timeout session alive
    setStatus(null);
    const introductions = coachPackage[id] ?? 1;
    const amount = Number(coachAmount[id] ?? CLUB2COACH_COACH_PACKAGES[introductions]);
    const { error } = await supabase.rpc("mark_club2coach_coach_paid", {
      target_listing_id: id,
      amount,
      introductions,
    });
    if (error) {
      setStatus(error.message);
      return;
    }
    setStatus(`Marked as paid — ${introductions} club introduction${introductions === 1 ? "" : "s"} included.`);
    await loadAll();
  }

  async function giftIntroductions(table: "club2coach_coach_listings" | "club2coach_club_vacancies", id: string, who: string, preset?: number) {
    let n = preset;
    if (!n) {
      const raw = window.prompt(`Gift how many free introductions to ${who}? (1-3)`, "1");
      if (raw === null) return;
      n = Number(raw);
    }
    if (!Number.isInteger(n) || n < 1 || n > 3) {
      setStatus("Enter a whole number from 1 to 3.");
      return;
    }
    if (!window.confirm(`Gift ${n} free introduction${n === 1 ? "" : "s"} to ${who}? Recorded as $0 — not a real payment.`)) return;
    supabase.rpc("refresh_admin_session");
    setStatus(null);
    const { error } = await supabase.rpc("gift_club2coach_introductions", {
      listing_table: table,
      target_listing_id: id,
      extra: n,
    });
    if (error) {
      setStatus(error.message);
      return;
    }
    setStatus(`Gifted ${n} free introduction${n === 1 ? "" : "s"} to ${who}.`);
    await loadAll();
    if (table === "club2coach_club_vacancies") await runAutoMatchSweep([id]);
  }

  async function markVacancyPaid(id: string) {
    supabase.rpc("refresh_admin_session"); // keep the idle-timeout session alive
    setStatus(null);
    const introductions = vacancyPackage[id] ?? 3;
    const amount = Number(vacancyAmount[id] ?? clubPackagesNow()[introductions] ?? 0);
    const { error } = await supabase.rpc("mark_club2coach_club_paid", {
      target_listing_id: id,
      amount,
      introductions,
    });
    if (error) {
      setStatus(error.message);
      return;
    }
    await loadAll();
    await runAutoMatchSweep([id]);
  }

  async function giftVacancy(id: string) {
    if (!window.confirm("Gift this vacancy for free? This activates it and includes the selected number of introductions, but records $0 — not a real payment.")) {
      return;
    }
    supabase.rpc("refresh_admin_session");
    setStatus(null);
    const introductions = vacancyPackage[id] ?? 3;
    const { error } = await supabase.rpc("gift_club2coach_vacancy", {
      target_listing_id: id,
      introductions,
    });
    if (error) {
      setStatus(error.message);
      return;
    }
    await loadAll();
    await runAutoMatchSweep([id]);
  }

  // Fills any vacancy's remaining paid slots with its current
  // top-scoring, not-yet-considered candidates. Idempotent — safe to
  // run repeatedly, since club2coach_shares has a unique constraint
  // on (coach, vacancy) so it can never double-suggest the same pair.
  // When auto_approve_matches is off (the default), new rows go in as
  // 'suggested' — invisible to both parties, no contact info shared —
  // and need an explicit Approve click. When it's on, they go straight
  // to 'approved', same as before.
  // vacancyIds: restrict the sweep to specific vacancies (e.g. right
  // after marking one paid); omit to sweep everything with open slots.
  async function runAutoMatchSweep(vacancyIds?: string[]) {
    if (!weights) return;
    setAutoMatching(true);

    const autoApproveOn = settings?.auto_approve_matches ?? false;
    const minScore = settings?.auto_approve_min_score ?? 0.7;
    let anyApproved = false;

    const targets = activeVacancies.filter((v) => {
      if (vacancyIds && !vacancyIds.includes(v.id)) return false;
      const entitledNow = clubEntitlement(v);
      if (entitledNow == null) return false;
      if (awaitingOutcome.has(v.id)) return false;
      const usedSlots = shares.filter((s) => s.club_vacancy_id === v.id).length;
      return usedSlots < entitledNow;
    });

    // Counts approvals made in this run, so a coach can't go past the cap between reloads.
    const runIntros = new Map<string, number>();
    let totalNew = 0;
    for (const vacancy of targets) {
      const usedSlots = shares.filter((s) => s.club_vacancy_id === vacancy.id).length;
      const remaining = (clubEntitlement(vacancy) ?? 0) - usedSlots;
      if (remaining <= 0) continue;

      const candidates = activeCoaches
        .filter((c) => introsThisActivation(c) + (runIntros.get(c.id) ?? 0) < introCapFor(c.activated_at) && !sharedPairs.has(`${c.id}:${vacancy.id}`))
        .map((coach) => {
          const coachPerson = people[coach.person_id];
          const vacancyWeights = vacancy.personal_weights ?? weights;
          const breakdown = scoreClub2CoachMatch(coach, coachPerson?.current_licence ?? null, vacancy, vacancyWeights, { useDistance: platformSettings?.distance_matching_enabled === true, coachPostcode: coachPerson?.postcode });
          return { coach, breakdown };
        })
        .filter(({ breakdown }) => breakdown.eligible) // a wrong-state pairing is never a candidate, auto or manual
        .sort((a, b) => b.breakdown.total - a.breakdown.total)
        .slice(0, remaining);

      for (const { coach, breakdown } of candidates) {
        const autoApprove = autoApproveOn && breakdown.total >= minScore; // below the minimum score: waits for your approval
        const { error } = await supabase.from("club2coach_shares").insert({
          coach_listing_id: coach.id,
          club_vacancy_id: vacancy.id,
          score: breakdown.total,
          admin_notes: "Auto-matched (top score)",
          status: autoApprove ? "approved" : "suggested",
        });
        if (!error) {
          totalNew += 1;
          if (autoApprove) anyApproved = true;
          if (autoApprove) runIntros.set(coach.id, (runIntros.get(coach.id) ?? 0) + 1);
          if (autoApprove && !vacancy.shared_at) {
            await supabase
              .from("club2coach_club_vacancies")
              .update({ shared_at: new Date().toISOString() })
              .eq("id", vacancy.id);
          }
        }
      }
    }

    setAutoMatching(false);
    if (totalNew > 0 && anyApproved) notifyMatches();
    if (totalNew > 0) {
      setStatus(
        anyApproved
          ? `Auto-matched ${totalNew} new introduction${totalNew === 1 ? "" : "s"}; any below ${Math.round(minScore * 100)}% are waiting for your approval.`
          : `Found ${totalNew} new suggested match${totalNew === 1 ? "" : "es"} — awaiting your approval.`
      );
    }
    await loadAll();
  }

  // "Why this match": the itemised score, where the coach is, and how long they're in matching. Native <details>, no state.
  function renderWhy(coach: Club2CoachCoachListing, b: Club2CoachScoreBreakdown, v: Club2CoachClubVacancy) {
    const person = people[coach.person_id];
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    const rows: [string, number][] = [
      ["Accreditation", b.accreditation],
      ["Ability level", b.ability],
      ["Competition level", b.competition_level],
      ["Age group", b.age_group],
      ["Geography", b.geography],
      ["Indicative pay", b.salary],
      ["Gender", b.gender],
    ];
    const list = (a?: string[] | null) => (a && a.length ? a.join(", ") : "any");
    return (
      <details className="mt-1 text-xs text-gray-600">
        <summary className="cursor-pointer font-semibold text-gray-500">Why this match</summary>
        <div className="mt-1 rounded border border-gray-200 bg-white p-2">
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-4">
            {rows.map(([label, val]) => (
              <span key={label}>{label}: <strong>{pct(val)}</strong></span>
            ))}
          </div>
          <p className="mt-2">
            <strong>Coach:</strong> regions {list(coach.preferred_regions)} · states {list(coach.state_preferences)} · postcode {person?.postcode ?? "not given"}
          </p>
          <p>
            <strong>Club:</strong> {v.region} · postcode {v.postcode ?? "not given"}
            {b.distanceKm != null && <> · about <strong>{Math.round(b.distanceKm)} km</strong> apart</>}
          </p>
          <p>
            <strong>In matching until:</strong>{" "}
            {coach.active_until ? new Date(coach.active_until).toLocaleDateString("en-GB") : "not activated"}
          </p>
          <p className="mt-1 text-gray-400">Ability/level/age/geography are overlap scores; 100% = the coach listed exactly what the club needs.</p>
        </div>
      </details>
    );
  }

  async function approveShare(shareId: string, vacancyId: string) {
    supabase.rpc("refresh_admin_session");
    await supabase.from("club2coach_shares").update({ status: "approved", admin_notes: "Approved by admin" }).eq("id", shareId);
    const vacancy = vacancies.find((v) => v.id === vacancyId);
    if (vacancy && !vacancy.shared_at) {
      await supabase
        .from("club2coach_club_vacancies")
        .update({ shared_at: new Date().toISOString() })
        .eq("id", vacancyId);
    }
    notifyMatches();
    await loadAll();
  }

  async function rejectShare(shareId: string) {
    supabase.rpc("refresh_admin_session");
    await supabase.from("club2coach_shares").delete().eq("id", shareId);
    await loadAll();
  }

  async function setAutoApproveMinScore(pct: number) {
    if (!settings || Number.isNaN(pct)) return;
    const value = Math.min(100, Math.max(0, Math.round(pct))) / 100;
    supabase.rpc("refresh_admin_session");
    setSettings({ ...settings, auto_approve_min_score: value });
    await supabase.from("admin_settings").update({ auto_approve_min_score: value }).eq("id", settings.id);
  }

  async function toggleAutoApprove(value: boolean) {
    if (!settings) return;
    supabase.rpc("refresh_admin_session");
    setSettings({ ...settings, auto_approve_matches: value });
    await supabase.from("admin_settings").update({ auto_approve_matches: value }).eq("id", settings.id);
  }

  // Global kill switch, checked server-side by the checkout API route
  // itself before it ever creates a Stripe session — this toggle
  // isn't just hiding a button in the UI, it genuinely stops new card
  // payments from being possible at all while it's off. Existing
  // paid listings are entirely unaffected either way.
  async function toggleStripePayments(value: boolean) {
    supabase.rpc("refresh_admin_session");
    const previous = platformSettings;
    setPlatformSettings({ ...(previous ?? {}), stripe_payments_enabled: value });
    const { data, error } = await supabase
      .from("platform_settings")
      .update({ stripe_payments_enabled: value })
      .eq("id", true)
      .select("stripe_payments_enabled");
    // The update only works from a master-PIN session. If nothing changed, put the
    // toggle back so the screen never claims payments are off while checkout is live.
    if (error || !data || data.length !== 1) {
      setPlatformSettings(previous);
      window.alert("Couldn't change the card payments switch. Check your master PIN session and try again.");
    }
  }

  // Use real postcode distance to sharpen the geography score (both products). Off by default. Same singleton row as
  // the card payments switch, so it works the same way: master-PIN session only, and it puts itself back if refused.
  async function toggleDistanceMatching(value: boolean) {
    supabase.rpc("refresh_admin_session");
    const previous = platformSettings;
    setPlatformSettings({ ...(previous ?? { stripe_payments_enabled: true }), distance_matching_enabled: value });
    const { data, error } = await supabase
      .from("platform_settings")
      .update({ distance_matching_enabled: value })
      .eq("id", true)
      .select("distance_matching_enabled");
    if (error || !data || data.length !== 1) {
      setPlatformSettings(previous);
      window.alert("Couldn't change the distance matching switch. Check your master PIN session and try again.");
    }
  }

  async function revokeShare(shareId: string) {
    if (!window.confirm("Undo this introduction? Both parties will lose access to each other's contact details.")) {
      return;
    }
    supabase.rpc("refresh_admin_session");
    // Undoing an approved introduction gives the coach their credit back: if their activation was closed by it
    // and the 30 days haven't run out, put the listing back into matching.
    const undone = shares.find((s) => s.id === shareId);
    await supabase.from("club2coach_shares").delete().eq("id", shareId);
    if (undone?.status === "approved") {
      const cl = coachListings.find((l) => l.id === undone.coach_listing_id);
      if (cl?.activated_at && cl.status === "expired") {
        const until = new Date(new Date(cl.activated_at).getTime() + COACH_ACTIVE_DAYS.club2coach * 86400000);
        if (until.getTime() > Date.now()) {
          await supabase.from("club2coach_coach_listings").update({ status: "active", active_until: until.toISOString() }).eq("id", cl.id);
        } else {
          setStatus("Introduction undone. That coach's 30 days had already run out — add them another credit by hand if they should get one back.");
        }
      }
    }
    await loadAll();
  }

  async function shareMatch(coachListingId: string, vacancyId: string, score: number) {
    if (awaitingOutcome.has(vacancyId)) {
      setStatus("This club hasn't said yet whether their last introduction worked out — waiting on their response before offering another.");
      return;
    }
    supabase.rpc("refresh_admin_session"); // keep the idle-timeout session alive
    setStatus(null);
    const { error } = await supabase.from("club2coach_shares").insert({
      coach_listing_id: coachListingId,
      club_vacancy_id: vacancyId,
      score,
      status: "approved", // a manual admin click is itself the review — goes live immediately
    });
    if (error) {
      setStatus(error.message);
      return;
    }

    // Start the club's 1-month contact-window clock on the FIRST
    // introduction only — later introductions for the same vacancy
    // don't reset it.
    const vacancy = vacancies.find((v) => v.id === vacancyId);
    if (vacancy && !vacancy.shared_at) {
      await supabase
        .from("club2coach_club_vacancies")
        .update({ shared_at: new Date().toISOString() })
        .eq("id", vacancyId);
    }

    setStatus("Details shared — both parties can now see each other's contact info.");
    notifyMatches();
    await loadAll();
  }

  async function updateWeight(key: keyof Club2CoachWeights, value: number) {
    if (!settings) return;
    supabase.rpc("refresh_admin_session"); // keep the idle-timeout session alive
    const newWeights = { ...(settings.weights as Club2CoachWeights), [key]: value };
    setSettings({ ...settings, weights: newWeights });
    await supabase.from("admin_settings").update({ weights: newWeights }).eq("id", settings.id);
  }

  // Per-vacancy weighting override — admin-only, never surfaced to clubs.
  // Starts from the vacancy's current effective weights (its own override,
  // or the global default) so the first slider nudge doesn't jump every
  // other criterion back to some blank state.
  async function updateVacancyWeight(vacancy: Club2CoachClubVacancy, key: keyof Club2CoachWeights, value: number) {
    if (!weights) return;
    supabase.rpc("refresh_admin_session");
    const base = vacancy.personal_weights ?? weights;
    const newWeights = { ...base, [key]: value };
    setVacancies((prev) => prev.map((v) => (v.id === vacancy.id ? { ...v, personal_weights: newWeights } : v)));
    await supabase.from("club2coach_club_vacancies").update({ personal_weights: newWeights }).eq("id", vacancy.id);
  }

  async function resetVacancyWeights(vacancyId: string) {
    supabase.rpc("refresh_admin_session");
    setVacancies((prev) => prev.map((v) => (v.id === vacancyId ? { ...v, personal_weights: null } : v)));
    await supabase.from("club2coach_club_vacancies").update({ personal_weights: null }).eq("id", vacancyId);
  }

  async function deleteListing(table: "club2coach_coach_listings" | "club2coach_club_vacancies", id: string) {
    if (!window.confirm("Delete this listing? It will be hidden from the owner and from matching — this can be undone from this tab.")) {
      return;
    }
    supabase.rpc("refresh_admin_session");
    await supabase.from(table).update({ deleted_at: new Date().toISOString() }).eq("id", id);
    await loadAll();
  }

  async function restoreListing(table: "club2coach_coach_listings" | "club2coach_club_vacancies", id: string) {
    supabase.rpc("refresh_admin_session");
    await supabase.from(table).update({ deleted_at: null }).eq("id", id);
    await loadAll();
  }

  // Permanent delete — only ever offered on an already soft-deleted
  // entry (see the "(deleted)" branch below), as a second, separate
  // confirmation. Unlike deleteListing above, this cannot be undone:
  // the row itself is gone. Any club2coach_shares referencing it are
  // cascade-deleted with it; the payments ledger row (if any) is left
  // in place but its listing_id will no longer resolve.
  async function permanentlyDeleteListing(
    table: "club2coach_coach_listings" | "club2coach_club_vacancies",
    id: string
  ) {
    if (
      !window.confirm(
        "Permanently delete this listing? This cannot be undone — the entry and its match history will be gone for good. (Any payment record stays in the payments ledger.)"
      )
    ) {
      return;
    }
    supabase.rpc("refresh_admin_session");
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) {
      window.alert(`Couldn't permanently delete: ${error.message}`);
      return;
    }
    await loadAll();
  }

  // Permanently deletes a person's whole shared profile — every listing
  // they hold on either product goes with them. Master-only (same tier
  // as PIN management and the Stripe switch) and refused server-side
  // (admin_delete_person) if they have any payment history, so this is
  // really for cleaning up bare/junk signups and unpaid listings, not
  // an alternative to the Listings tab's own delete controls.
  async function deletePerson(personId: string, name: string) {
    if (
      !window.confirm(
        `Permanently delete ${name}? This removes their profile and every listing they hold on Club2Coach and Coach2Mentor. This cannot be undone. If they have payment history, their details are anonymised instead and the payment records are kept.`
      )
    ) {
      return;
    }
    await supabase.rpc("refresh_admin_session");
    const res = await fetch("/api/admin/erase-person", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ personId }),
    });
    const result = await res.json().catch(() => ({ ok: false, error: "Unexpected response." }));
    if (!result.ok) {
      window.alert(`Couldn't delete: ${result.error ?? "unknown error"}`);
      return;
    }
    if (result.outcome === "anonymised") {
      window.alert("This person has payment history, so their details were anonymised and their login blocked. The payment records were kept.");
    }
    if (result.problems?.length) {
      window.alert(`Done, but check: ${result.problems.join("; ")}`);
    }
    if (expandedPersonId === personId) setExpandedPersonId(null);
    await loadAll();
  }

  async function addAdminPin(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    supabase.rpc("refresh_admin_session");
    const { error } = await supabase.rpc("add_admin_pin", {
      new_pin: newPin,
      new_label: newPinLabel || null,
    });
    if (error) setStatus(error.message);
    else {
      setStatus("New admin PIN added.");
      setNewPin("");
      setNewPinLabel("");
      await loadAdminPins();
    }
  }

  async function revokeAdminPin(id: string, label: string | null) {
    if (!window.confirm(`Revoke ${label || "this"} admin PIN? They'll lose admin access immediately.`)) {
      return;
    }
    setStatus(null);
    supabase.rpc("refresh_admin_session");
    const { error } = await supabase.rpc("revoke_admin_pin", { target_id: id });
    if (error) setStatus(error.message);
    else {
      setStatus("PIN revoked.");
      await loadAdminPins();
    }
  }

  async function runFullPinReset() {
    const nonMasterCount = adminPins.filter((p) => !p.is_master).length;
    if (nonMasterCount === 0) {
      setStatus("Nothing to reset — there are no non-master PINs.");
      return;
    }
    if (
      !window.confirm(
        `Full PIN reset: this permanently removes all ${nonMasterCount} non-master admin PIN${
          nonMasterCount === 1 ? "" : "s"
        }. Master PIN(s) are untouched, so you'll always still be able to get back in. This can't be undone — continue?`
      )
    ) {
      return;
    }
    setStatus(null);
    supabase.rpc("refresh_admin_session");
    const { error } = await supabase.rpc("full_pin_reset");
    if (error) setStatus(error.message);
    else {
      setStatus("Full PIN reset complete — every non-master PIN has been removed.");
      await loadAdminPins();
    }
  }

  function startEditingLabel(p: AdminPinRow) {
    setEditingPinId(p.id);
    setEditingLabelValue(p.label || "");
  }

  async function saveLabel(id: string) {
    setStatus(null);
    supabase.rpc("refresh_admin_session");
    const { error } = await supabase.rpc("update_admin_pin_label", {
      target_id: id,
      new_label: editingLabelValue || null,
    });
    if (error) setStatus(error.message);
    else {
      setEditingPinId(null);
      await loadAdminPins();
    }
  }

  const unpaidCoaches = coachListings.filter((l) => !l.paid && !l.deleted_at);
  const topupRequests = coachListings.filter((l) => l.topup_requested != null && !l.deleted_at);
  // A superseded vacancy was retired by its own club via Repost — it's
  // history, not something still waiting on your approval.
  const unpaidVacancies = vacancies.filter((v) => !v.paid && !v.deleted_at && v.status !== "superseded");
  // Flags a club stacking up unapproved vacancies — not a hard limit
  // (a club legitimately hiring two roles at once looks the same), just
  // a nudge to glance twice before approving another one for them.
  const unpaidVacancyCountByClub = unpaidVacancies.reduce<Record<string, number>>((acc, v) => {
    acc[v.club_name] = (acc[v.club_name] ?? 0) + 1;
    return acc;
  }, {});
  // Excludes coaches who've used up their own paid introduction quota
  // — once shared to as many clubs as they paid for, they stop being
  // a candidate anywhere until they top up, regardless of how well
  // they'd otherwise score against a vacancy.
  function coachIntroductionsUsed(coachListingId: string) {
    return shares.filter((s) => s.coach_listing_id === coachListingId).length;
  }
  // A coach is matchable only while their activation window is open (Activate button).
  // One credit = up to 3 club introductions (5 for activations before 13 Oct 2026) in the 30 days: a coach at the cap is done.
  const introsThisActivation = (l: Club2CoachCoachListing) =>
    shares.filter((s) => s.coach_listing_id === l.id && s.status === "approved" && !!l.activated_at && s.shared_at >= l.activated_at).length;
  const activeCoaches = coachListings.filter((l) => isActivated(l) && introsThisActivation(l) < introCapFor(l.activated_at));
  const activeVacancies = vacancies.filter(
    (v) =>
      v.paid &&
      v.status !== "filled" &&
      v.status !== "expired" &&
      v.status !== "refunded" &&
      v.status !== "superseded" && // retired by its own club via Repost — the new vacancy is what's live
      !v.deleted_at
  );
  const sharedPairs = new Set(shares.map((s) => `${s.coach_listing_id}:${s.club_vacancy_id}`));

  // A vacancy with an approved share the club hasn't yet said "filled"
  // or "not filled" about is held back from any further match — manual
  // or auto — until they respond. Every match is still charged the
  // moment it's made; this only paces how many can pile up unanswered.
  const awaitingOutcome = new Set(
    shares.filter((s) => s.status === "approved" && s.outcome === "pending").map((s) => s.club_vacancy_id)
  );

  const weights = settings?.weights as Club2CoachWeights | undefined;

  // Grouped by vacancy rather than a flat coach×vacancy list — this is
  // what actually lets you track "2 of 3 introductions shared" per
  // club without different clubs' candidates getting mixed together.
  const clubNamesForFilter = Array.from(new Set(activeVacancies.map((v) => v.club_name))).sort();

  const vacancyGroups = activeVacancies
    .filter((v) => matchesClubFilter === "all" || v.club_name === matchesClubFilter)
    .filter((v) => matchesStateFilter === "all" || v.state === matchesStateFilter)
    .map((vacancy) => {
      const vacancyShares = shares.filter((s) => s.club_vacancy_id === vacancy.id);
      const approvedCount = vacancyShares.filter((s) => s.status === "approved").length;
      const suggestedCount = vacancyShares.filter((s) => s.status === "suggested").length;
      const usedSlots = approvedCount + suggestedCount; // a pending suggestion still reserves its slot
      const entitled = clubEntitlement(vacancy);
      const remaining = entitled != null ? Math.max(0, entitled - usedSlots) : null;
      const vacancyWeights = weights ? vacancy.personal_weights ?? weights : undefined;
      const candidates = vacancyWeights
        ? activeCoaches
            .map((coach) => {
              const coachPerson = people[coach.person_id];
              const breakdown = scoreClub2CoachMatch(coach, coachPerson?.current_licence ?? null, vacancy, vacancyWeights, { useDistance: platformSettings?.distance_matching_enabled === true, coachPostcode: coachPerson?.postcode });
              const shareRow = shares.find(
                (s) => s.coach_listing_id === coach.id && s.club_vacancy_id === vacancy.id
              );
              return { coach, breakdown, shareRow };
            })
            .sort((a, b) => b.breakdown.total - a.breakdown.total)
        : [];
      return { vacancy, approvedCount, suggestedCount, entitled, remaining, candidates, awaitingOutcome: awaitingOutcome.has(vacancy.id) };
    })
    .filter((g) => {
      if (matchesFilter === "all") return true;
      const full = g.entitled != null && g.remaining === 0;
      return matchesFilter === "shared" ? full : !full;
    })
    // Submission order — oldest vacancy first, so you work through them
    // in the order clubs actually paid, not by whichever has the
    // highest-scoring candidate today.
    .sort((a, b) => new Date(a.vacancy.created_at).getTime() - new Date(b.vacancy.created_at).getTime());

  const filteredSupportQueries = supportQueries.filter(
    (q) => supportFilter === "all" || q.status === supportFilter
  );

  const allPeople = Object.values(people).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const newSignupsCount = allPeople.filter(
    (p) => Date.now() - new Date(p.created_at).getTime() < 24 * 60 * 60 * 1000
  ).length;

  // Bold tab names: something new has happened in that tab since this admin last looked at it.
  const { hasNew } = useTabActivity(
    tab,
    ["unpaid", "matches", "listings", "support", "people", "payments"],
    {
      unpaid: maxTime(unpaidCoaches.map((l) => l.created_at), unpaidVacancies.map((v) => v.created_at), topupRequests.map((l) => l.updated_at)),
      matches: maxTime(shares.map((s) => s.shared_at), shares.map((s) => s.coach_responded_at)),
      listings: maxTime(coachListings.map((l) => l.created_at), vacancies.map((v) => v.created_at), c2mCoachListings.map((l) => l.created_at), c2mMentorListings.map((l) => l.created_at)),
      support: maxTime(supportQueries.map((q) => q.created_at)),
      people: maxTime(allPeople.map((p) => p.created_at)),
      payments: maxTime(payments.map((p) => p.created_at)),
    },
    "c2c"
  );

  function passesListingsFilter(l: { paid: boolean; deleted_at: string | null }) {
    if (listingsDeletedFilter === "active" && l.deleted_at) return false;
    if (listingsPaidFilter === "paid" && !l.paid) return false;
    if (listingsPaidFilter === "unpaid" && l.paid) return false;
    return true;
  }

  // Newest first, with superseded (old edited copies) and deleted rows pushed to the bottom.
  function listingsOrder(a: { created_at: string; status: string; deleted_at: string | null }, b: { created_at: string; status: string; deleted_at: string | null }) {
    const rank = (x: { status: string; deleted_at: string | null }) => (x.deleted_at ? 2 : x.status === "superseded" ? 1 : 0);
    return rank(a) - rank(b) || (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0);
  }
  const filteredCoachListingsForListingsTab = coachListings.filter(passesListingsFilter).sort(listingsOrder);
  const filteredVacanciesForListingsTab = vacancies.filter(passesListingsFilter).sort(listingsOrder);

  // Everything this one person has been matched with, across every
  // role they hold and BOTH products — a Club2Coach coach listing's
  // shares (which clubs), a club vacancy's shares (which coaches), a
  // Coach2Mentor coach listing's requests (which mentors), a mentor
  // listing's requests (which coaches). One person can hold any
  // combination of these four roles. Built from data already loaded
  // for the other tabs (plus the read-only Coach2Mentor tables loaded
  // alongside them), so this needs no extra query.
  function activityForPerson(personId: string) {
    const asCoachListings = coachListings.filter((l) => l.person_id === personId);
    const asClubVacancies = vacancies.filter((v) => v.person_id === personId);
    const asC2mCoachListings = c2mCoachListings.filter((l) => l.person_id === personId);
    const asC2mMentorListings = c2mMentorListings.filter((m) => m.person_id === personId);

    const coachSide = asCoachListings.map((listing) => {
      const listingShares = shares.filter((s) => s.coach_listing_id === listing.id);
      const matches = listingShares
        .map((s) => {
          const vacancy = vacancies.find((v) => v.id === s.club_vacancy_id);
          return vacancy ? { share: s, vacancy } : null;
        })
        .filter((m): m is { share: Club2CoachShare; vacancy: Club2CoachClubVacancy } => m !== null)
        .sort((a, b) => new Date(b.share.shared_at).getTime() - new Date(a.share.shared_at).getTime());
      return { listing, matches };
    });

    const clubSide = asClubVacancies.map((vacancy) => {
      const vacancyShares = shares.filter((s) => s.club_vacancy_id === vacancy.id);
      const matches = vacancyShares
        .map((s) => {
          const listing = coachListings.find((l) => l.id === s.coach_listing_id);
          const coachPerson = listing ? people[listing.person_id] : undefined;
          return listing ? { share: s, listing, coachPerson } : null;
        })
        .filter(
          (m): m is { share: Club2CoachShare; listing: Club2CoachCoachListing; coachPerson: Person | undefined } =>
            m !== null
        )
        .sort((a, b) => new Date(b.share.shared_at).getTime() - new Date(a.share.shared_at).getTime());
      return { vacancy, matches };
    });

    // Coach2Mentor: this person as a coach seeking a mentor.
    const c2mCoachSide = asC2mCoachListings.map((listing) => {
      const listingRequests = c2mRequests
        .filter((r) => r.coach_listing_id === listing.id)
        .map((r) => {
          const mentorListing = c2mMentorListings.find((m) => m.id === r.mentor_listing_id);
          const mentorPerson = mentorListing ? people[mentorListing.person_id] : undefined;
          return mentorListing ? { request: r, mentorListing, mentorPerson } : null;
        })
        .filter(
          (
            m
          ): m is { request: Coach2MentorRequest; mentorListing: Coach2MentorMentorListing; mentorPerson: Person | undefined } =>
            m !== null
        )
        .sort((a, b) => new Date(b.request.created_at).getTime() - new Date(a.request.created_at).getTime());
      return { listing, requests: listingRequests };
    });

    // Coach2Mentor: this person as a mentor.
    const c2mMentorSide = asC2mMentorListings.map((listing) => {
      const listingRequests = c2mRequests
        .filter((r) => r.mentor_listing_id === listing.id)
        .map((r) => {
          const coachListing = c2mCoachListings.find((c) => c.id === r.coach_listing_id);
          const coachPerson = coachListing ? people[coachListing.person_id] : undefined;
          return coachListing ? { request: r, coachListing, coachPerson } : null;
        })
        .filter(
          (
            m
          ): m is { request: Coach2MentorRequest; coachListing: Coach2MentorCoachListing; coachPerson: Person | undefined } =>
            m !== null
        )
        .sort((a, b) => new Date(b.request.created_at).getTime() - new Date(a.request.created_at).getTime());
      return { listing, requests: listingRequests };
    });

    return { coachSide, clubSide, c2mCoachSide, c2mMentorSide };
  }

  // Compact "label: value" line, skipped entirely when there's nothing
  // to show — keeps the detail panels from filling up with empty rows
  // for optional fields nobody filled in.
  function DetailLine({ label, value }: { label: string; value: string | null | undefined }) {
    if (!value) return null;
    return (
      <p className="text-xs text-gray-600">
        <span className="font-semibold text-gray-500">{label}:</span> {value}
      </p>
    );
  }

  function formatSalaryRange(min: number | null, max: number | null, negotiable?: boolean) {
    const parts: string[] = [];
    if (min != null || max != null) {
      if (min != null && max != null) parts.push(`$${min.toLocaleString()}–$${max.toLocaleString()}${max >= 100000 ? "+" : ""}`);
      else parts.push(`$${(min ?? max)!.toLocaleString()}`);
    }
    if (negotiable) parts.push("negotiable");
    return parts.length > 0 ? parts.join(", ") : null;
  }

  function requestStatusBadge(status: Coach2MentorRequest["status"]) {
    const styles: Record<Coach2MentorRequest["status"], string> = {
      accepted: "bg-green-100 text-green-700",
      pending: "bg-blue-100 text-blue-700",
      suggested: "bg-gray-100 text-gray-600",
      declined: "bg-red-100 text-red-600",
    };
    return (
      <span className={`rounded-full px-2 py-0.5 font-medium ${styles[status]}`}>{status}</span>
    );
  }


  function FilterPills<T extends string>({
    value,
    onChange,
    options,
  }: {
    value: T;
    onChange: (v: T) => void;
    options: { value: T; label: string }[];
  }) {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        {options.map((opt) => (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              value === opt.value ? "bg-gray-800 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    );
  }

  if (loading) return <p className="py-8 text-sm text-gray-500">Loading…</p>;

  return (
    <div className="py-8">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-600">
          {coachListings.length} coach listings · {vacancies.length} vacancies
        </p>
        <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={copyShareLink}
          title="Copy a ready-to-paste email introducing Coach In Mind, with the logo and homepage link"
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50"
        >
          {shareCopied ? "Copied!" : "Share"}
        </button>
        <button
          type="button"
          onClick={shareByText}
          title="Send the sign-up link by text message or any app on your phone"
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50"
        >
          Text sign-up link
        </button>
        <button
          type="button"
          onClick={shareFlyerLink}
          title="Share the printable flyer with the sign-up QR code"
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50"
        >
          Share flyer
        </button>
        <QrCodeButton />
        </div>
      </div>

      <div className="mt-3"><OtherProductLink other="c2m" /></div>

      <EmailFailureBanner />

      {([
        { label: "Operations", bar: "#191B41", bg: "rgba(25,27,65,0.06)", tabs: ["overview", "unpaid", "matches", "weighting", "listings", "clubs", "admins", "support", "people", "payments"] as Tab[] },
        { label: "Marketing & tools", bar: "#B8935A", bg: "rgba(184,147,90,0.14)", tabs: ["promos", "invites", "announcements", "map", "guide"] as Tab[] },
      ]).map((group, gi) => (
        <div
          key={gi}
          className={`overflow-hidden rounded-lg border-l-4 ${gi === 0 ? "mt-4" : "mt-3"}`}
          style={{ borderColor: group.bar, background: group.bg }}
        >
          <p className="px-3 pt-2 text-sm font-bold uppercase tracking-wider" style={{ color: group.bar }}>
            {group.label}
          </p>
          <div className="flex flex-wrap px-1">
            {group.tabs.map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-shrink-0 px-2.5 py-2 text-sm capitalize ${hasNew(t) ? "font-extrabold text-gray-900" : "font-medium"} ${
                  tab === t ? "border-b-2 border-accent text-accent" : hasNew(t) ? "" : "text-gray-500"
                }`}
                style={tab === t ? { borderColor: "var(--accent-dark)", color: "var(--accent-dark)" } : {}}
              >
                {t === "unpaid"
                  ? `Unpaid (${unpaidCoaches.length + unpaidVacancies.length + topupRequests.length})`
                  : t === "support"
                  ? `Support (${supportQueries.filter((q) => q.status === "open").length})`
                  : t === "people"
                  ? `People${newSignupsCount > 0 ? ` (${newSignupsCount} new)` : ""}`
                  : t === "map"
                  ? `Map${postcodeConflicts > 0 ? ` (${postcodeConflicts} to check)` : ""}`
                  : t === "weighting"
                  ? "loading"
                  : t === "guide"
                  ? "Admin guide"
                  : t}
              </button>
            ))}
          </div>
        </div>
      ))}

      {status && (
        <p className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">
          <span>{status}</span>
          {status.includes("awaiting your approval") && tab !== "matches" && (
            <button
              type="button"
              onClick={() => {
                setTab("matches");
                setStatus(null);
              }}
              className="rounded-lg bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Go to Matches →
            </button>
          )}
        </p>
      )}

      {tab === "overview" && (
        <>
          <AdminToDo
            coachListings={coachListings}
            vacancies={vacancies}
            shares={shares}
            unpaidCount={unpaidCoaches.length + unpaidVacancies.length + topupRequests.length}
            supportOpen={supportQueries.filter((q) => q.status === "open").length}
            newSignups={newSignupsCount}
            postcodeConflicts={postcodeConflicts}
            go={(t) => setTab(t as Tab)}
          />
          <AdminOverview coachListings={coachListings} vacancies={vacancies} shares={shares} people={people} />
        </>
      )}

      {tab === "unpaid" && (
        <div className="mt-6 flex flex-col gap-6">
          {topupRequests.length > 0 && (
            <div>
              <h2 className="font-semibold">Coaches requesting a top-up</h2>
              <div className="mt-2 flex flex-col gap-2">
                {topupRequests.map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 p-3">
                    <div>
                      <p className="text-sm font-medium">{people[l.person_id]?.full_name ?? "Unknown"}</p>
                      <p className="text-xs text-blue-700">
                        Wants {l.topup_requested} more introduction{l.topup_requested === 1 ? "" : "s"} — currently
                        has {l.included_introductions ?? 0}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        placeholder={`$${CLUB2COACH_COACH_PACKAGES[l.topup_requested ?? 1]}`}
                        value={topupAmount[l.id] ?? ""}
                        onChange={(e) => setTopupAmount((prev) => ({ ...prev, [l.id]: e.target.value }))}
                        className="w-20 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                      />
                      <button
                        onClick={() => confirmTopup(l.id, l.topup_requested as number)}
                        className="btn-accent rounded-lg px-3 py-1.5 text-sm font-semibold"
                      >
                        Confirm top-up
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <h2 className="font-semibold">Coach listings awaiting payment</h2>
            {unpaidCoaches.length === 0 ? (
              <EmptyState message="No coach listings awaiting payment right now." />
            ) : (
              <div className="mt-2 flex flex-col gap-2">
                {unpaidCoaches.map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-lg border bg-white p-3">
                    <div>
                      <p className="text-sm font-medium">{people[l.person_id]?.full_name ?? "Unknown"}</p>
                      <p className="text-xs text-gray-500">{l.role_sought}</p>
                      {l.included_introductions != null && (
                        <p className="text-xs text-blue-600">
                          Requested: {l.included_introductions} introduction
                          {l.included_introductions === 1 ? "" : "s"}
                        </p>
                      )}
                      {l.notes && <p className="mt-1 text-xs italic text-gray-400">Notes: {l.notes}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={coachPackage[l.id] ?? l.included_introductions ?? 1}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setCoachPackage((prev) => ({ ...prev, [l.id]: n }));
                          setCoachAmount((prev) => ({ ...prev, [l.id]: String(CLUB2COACH_COACH_PACKAGES[Number(n)]) }));
                        }}
                        className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                      >
                        {Object.keys(CLUB2COACH_COACH_PACKAGES).map((n) => (
                          <option key={n} value={n}>
                            {n} intro{n === "1" ? "" : "s"}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        placeholder={`$${CLUB2COACH_COACH_PACKAGES[coachPackage[l.id] ?? l.included_introductions ?? 1]}`}
                        value={coachAmount[l.id] ?? ""}
                        onChange={(e) => setCoachAmount((prev) => ({ ...prev, [l.id]: e.target.value }))}
                        className="w-20 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                      />
                      <button
                        onClick={() => markCoachPaid(l.id)}
                        className="btn-accent rounded-lg px-3 py-1.5 text-sm font-semibold"
                      >
                        Mark paid
                      </button>
                      <button
                        onClick={() =>
                          giftIntroductions("club2coach_coach_listings", l.id, people[l.person_id]?.full_name ?? "this coach", coachPackage[l.id] ?? l.included_introductions ?? 1)
                        }
                        className="rounded-lg border border-purple-200 px-3 py-1.5 text-sm font-semibold text-purple-700 hover:bg-purple-50"
                      >
                        Gift free
                      </button>
                      <button
                        onClick={() => deleteListing("club2coach_coach_listings", l.id)}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h2 className="font-semibold">Vacancies awaiting payment</h2>
            {unpaidVacancies.length === 0 ? (
              <EmptyState message="No vacancies awaiting payment right now." />
            ) : (
              <div className="mt-2 flex flex-col gap-2">
                {unpaidVacancies.map((v) => (
                  <div key={v.id} className="flex items-center justify-between rounded-lg border bg-white p-3">
                    <div>
                      <p className="text-sm font-medium">
                        {v.club_name}
                        {unpaidVacancyCountByClub[v.club_name] > 1 && (
                          <span
                            className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"
                            title="This club has more than one unapproved vacancy open right now"
                          >
                            {unpaidVacancyCountByClub[v.club_name]} unpaid at this club
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        {v.role_being_recruited} · {v.competition_level}
                      </p>
                      {renderClubContact(v)}
                      {v.notes && <p className="mt-1 text-xs italic text-gray-400">Notes: {v.notes}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={vacancyPackage[v.id] ?? 3}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setVacancyPackage((prev) => ({ ...prev, [v.id]: n }));
                          setVacancyAmount((prev) => ({ ...prev, [v.id]: String(clubPackagesNow()[n] ?? "") }));
                        }}
                        className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                      >
                        {["1", "2", "3"].map((n) => (
                          <option key={n} value={n}>
                            {n} intro{n === "1" ? "" : "s"}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        placeholder={clubPackagesNow()[vacancyPackage[v.id] ?? 3] ? `$${clubPackagesNow()[vacancyPackage[v.id] ?? 3]}` : "$"}
                        value={vacancyAmount[v.id] ?? ""}
                        onChange={(e) => setVacancyAmount((prev) => ({ ...prev, [v.id]: e.target.value }))}
                        className="w-20 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                      />
                      <button
                        onClick={() => markVacancyPaid(v.id)}
                        className="btn-accent rounded-lg px-3 py-1.5 text-sm font-semibold"
                      >
                        Mark paid
                      </button>
                      <button
                        onClick={() => giftVacancy(v.id)}
                        className="rounded-lg border border-purple-200 px-3 py-1.5 text-sm font-semibold text-purple-700 hover:bg-purple-50"
                      >
                        Gift free
                      </button>
                      <button
                        onClick={() => deleteListing("club2coach_club_vacancies", v.id)}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "matches" && (
        <div className="mt-6">
          <div className="mb-4 flex flex-wrap items-center gap-4">
            <FilterPills
              value={matchesFilter}
              onChange={setMatchesFilter}
              options={[
                { value: "all", label: "All vacancies" },
                { value: "unshared", label: "Needs sharing" },
                { value: "shared", label: "Fully shared" },
              ]}
            />
            <select
              value={matchesClubFilter}
              onChange={(e) => setMatchesClubFilter(e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
            >
              <option value="all">All clubs</option>
              {clubNamesForFilter.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={matchesStateFilter}
              onChange={(e) => setMatchesStateFilter(e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
            >
              <option value="all">All states</option>
              <option value="VIC">Victoria</option>
              <option value="TAS">Tasmania</option>
            </select>
            <button
              onClick={() => runAutoMatchSweep()}
              disabled={autoMatching}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              {autoMatching ? "Matching…" : "Re-run auto-match now"}
            </button>
          </div>

          <label className="mb-4 flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={settings?.auto_approve_matches ?? false}
              onChange={(e) => toggleAutoApprove(e.target.checked)}
            />
            Fully automate matching — skip review and share top matches immediately
          </label>
          <label className={`-mt-2 mb-4 ml-6 flex flex-wrap items-center gap-2 text-sm ${settings?.auto_approve_matches ? "text-gray-700" : "text-gray-400"}`}>
            Only if the match is at least
            <input
              key={settings?.auto_approve_min_score ?? 0.7}
              type="number"
              min={0}
              max={100}
              defaultValue={Math.round((settings?.auto_approve_min_score ?? 0.7) * 100)}
              onBlur={(e) => setAutoApproveMinScore(Number(e.target.value))}
              className="w-16 rounded border px-2 py-1 text-gray-700"
            />
            % — lower scores come to you to approve
            {!settings?.auto_approve_matches && <span className="text-xs">(only applies when automation is ticked)</span>}
          </label>

          {vacancyGroups.length === 0 ? (
            <EmptyState
              message={
                activeVacancies.length === 0
                  ? "No active, paid vacancies yet — nothing to match."
                  : "No vacancies match this filter."
              }
            />
          ) : (
            <div className="flex flex-col gap-4">
              {vacancyGroups.map(({ vacancy, approvedCount, suggestedCount, entitled, remaining, candidates, awaitingOutcome }) => (
                <div key={vacancy.id} className="rounded-xl border bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">
                        {vacancy.club_name}
                        {vacancy.state && (
                          <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                            {STATE_LABELS[vacancy.state]}
                          </span>
                        )}{" "}
                        — {vacancy.role_being_recruited}
                      </p>
                      <p className="text-xs text-gray-500">
                        {vacancy.competition_level} · {vacancy.region} · Advertised{" "}
                        {new Date(vacancy.created_at).toLocaleDateString("en-GB")}
                      </p>
                      {renderClubContact(vacancy)}
                      {shares.filter((x) => x.club_vacancy_id === vacancy.id && x.outcome === "not_filled").length >= 2 && (
                        <p className="mt-1 text-xs font-semibold text-amber-700">
                          ⚠ This club has reported "not filled" {shares.filter((x) => x.club_vacancy_id === vacancy.id && x.outcome === "not_filled").length} times — check before approving another.
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {suggestedCount > 0 && (
                        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                          {suggestedCount} pending your approval
                        </span>
                      )}
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          entitled != null && remaining === 0
                            ? "bg-green-100 text-green-800"
                            : "bg-blue-50 text-blue-800"
                        }`}
                      >
                        {entitled != null
                          ? `${approvedCount} of ${entitled} approved`
                          : `${approvedCount} shared (no package set)`}
                      </span>
                    </div>
                  </div>
                  {vacancy.pack_discounted && (
                    <p className="mt-1 text-xs text-gray-600">
                      Discounted pack (${vacancy.price_aud ?? "?"}).{" "}
                      {vacancy.price_terms_accepted_at
                        ? `Price terms accepted ${new Date(vacancy.price_terms_accepted_at).toLocaleDateString("en-GB")}.`
                        : "No price-terms acceptance recorded."}{" "}
                      {vacancy.peak_topped_up
                        ? "Topped up — keeps all introductions."
                        : `From 1 August covers ${PEAK_CONVERTED_INTROS} introductions unless topped up ($${clubPeakTopupPrice()}).`}
                    </p>
                  )}
                  {vacancy.notes && (
                    <p className="mt-1 text-xs italic text-gray-400">Club notes: {vacancy.notes}</p>
                  )}

                  {entitled != null && remaining === 0 && suggestedCount === 0 && (
                    <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">
                      ✓ All paid introductions for this vacancy have been approved and shared.
                    </p>
                  )}

                  {awaitingOutcome && (
                    <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Waiting on the club to confirm whether their last introduction worked out —
                      no further match will be offered for this vacancy until they respond.
                    </p>
                  )}

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      onClick={() =>
                        setExpandedWeighting((prev) => {
                          const next = new Set(prev);
                          if (next.has(vacancy.id)) next.delete(vacancy.id);
                          else next.add(vacancy.id);
                          return next;
                        })
                      }
                      className="text-xs font-semibold text-gray-500 hover:underline"
                    >
                      {expandedWeighting.has(vacancy.id) ? "Hide loading" : "Customise loading"}
                    </button>
                    {vacancy.personal_weights && (
                      <span className="rounded-full bg-purple-50 px-2 py-0.5 text-xs font-medium text-purple-700">
                        Custom loading active
                      </span>
                    )}
                  </div>

                  {expandedWeighting.has(vacancy.id) && weights && (
                    <div className="mt-2 rounded-lg border border-gray-100 bg-gray-50 p-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-gray-500">
                          Overrides the global loading for this vacancy only. Not shown to the club.
                        </p>
                        {vacancy.personal_weights && (
                          <button
                            onClick={() => resetVacancyWeights(vacancy.id)}
                            className="text-xs font-semibold text-red-500 hover:underline"
                          >
                            Reset to default
                          </button>
                        )}
                      </div>
                      {(Object.keys(weights) as (keyof Club2CoachWeights)[]).map((key) => {
                        const effective = vacancy.personal_weights ?? weights;
                        return (
                          <div key={key} className="mt-3">
                            <div className="flex justify-between text-xs">
                              <span className="capitalize">{key === "salary" ? "pay" : key.replace("_", " ")}</span>
                              <span>{effective[key]}</span>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={10}
                              value={effective[key]}
                              onChange={(e) => updateVacancyWeight(vacancy, key, Number(e.target.value))}
                              className="w-full"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-3 flex flex-col gap-1.5">
                    {/* Pending suggestions — invisible to the coach and club until you approve them */}
                    {candidates
                      .filter((c) => c.shareRow?.status === "suggested")
                      .map(({ coach, breakdown, shareRow }) => (
                        <div
                          key={coach.id}
                          className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2"
                        >
                          <div>
                            <p className="text-sm">{people[coach.person_id]?.full_name}</p>
                            {coach.notes && (
                              <p className="text-xs italic text-gray-400">Coach notes: {coach.notes}</p>
                            )}
                            {renderWhy(coach, breakdown, vacancy)}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">
                              Suggested
                            </span>
                            <span className="text-sm font-bold" style={{ color: "var(--accent-dark)" }}>
                              {Math.round(breakdown.total * 100)}%
                            </span>
                            <button
                              onClick={() => shareRow && approveShare(shareRow.id, vacancy.id)}
                              className="btn-accent rounded-lg px-3 py-1 text-xs font-semibold"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => shareRow && rejectShare(shareRow.id)}
                              className="text-xs font-semibold text-red-500 hover:underline"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}

                    {/* Approved — contact details are actually visible to both parties */}
                    {candidates
                      .filter((c) => c.shareRow?.status === "approved")
                      .map(({ coach, breakdown, shareRow }) => (
                        <div
                          key={coach.id}
                          className="flex items-center justify-between rounded-lg border border-green-100 bg-green-50/50 px-3 py-2"
                        >
                          <div>
                            <p className="text-sm">{people[coach.person_id]?.full_name}</p>
                            {coach.notes && (
                              <p className="text-xs italic text-gray-400">Coach notes: {coach.notes}</p>
                            )}
                            {renderWhy(coach, breakdown, vacancy)}
                          </div>
                          <div className="flex items-center gap-3">
                            {shareRow?.admin_notes === "Auto-matched (top score)" ? (
                              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">
                                Auto
                              </span>
                            ) : (
                              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
                                Approved by you
                              </span>
                            )}
                            <span className="text-sm font-bold" style={{ color: "var(--accent-dark)" }}>
                              {Math.round(breakdown.total * 100)}%
                            </span>
                            {shareRow?.coach_response === "hired" && shareRow.outcome !== "filled" && (
                              <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700" title="The coach says they took this role, but the club hasn't marked it filled">
                                ⚠ Coach says hired — club says {shareRow.outcome === "not_filled" ? "not filled" : "no answer yet"}
                              </span>
                            )}
                            {shareRow?.coach_response === "hired" && shareRow.outcome === "filled" && (
                              <span className="text-xs text-gray-500">Coach confirms hired</span>
                            )}
                            {shareRow?.coach_response === "not_hired" && shareRow.outcome === "filled" && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800" title="The club marked this role filled, but the coach says they did not take it. The club may have appointed someone else.">
                                ⚠ Club says filled — coach says not hired
                              </span>
                            )}
                            {shareRow?.outcome_note && (
                              <span className="max-w-xs text-xs italic text-gray-600" title="Optional note from the club (admin only)">
                                Club note: {shareRow.outcome_note}
                              </span>
                            )}
                            <span className="text-xs text-green-600">✓ Shared</span>
                            <button
                              onClick={() => shareRow && revokeShare(shareRow.id)}
                              className="text-xs font-semibold text-red-500 hover:underline"
                            >
                              Undo
                            </button>
                          </div>
                        </div>
                      ))}

                    {/* Other available candidates — only while slots remain and the
                        club has told us what happened with their last one */}
                    {!awaitingOutcome &&
                      (entitled == null || remaining! > 0) &&
                      candidates
                        .filter((c) => !c.shareRow && c.breakdown.eligible) // a wrong-state pairing is never offered as a new candidate
                        .slice(0, 10)
                        .map(({ coach, breakdown }) => (
                          <div
                            key={coach.id}
                            className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2"
                          >
                            <div>
                              <p className="text-sm">{people[coach.person_id]?.full_name}</p>
                              {coach.notes && (
                                <p className="text-xs italic text-gray-400">Coach notes: {coach.notes}</p>
                              )}
                              {renderWhy(coach, breakdown, vacancy)}
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-sm font-bold" style={{ color: "var(--accent-dark)" }}>
                                {Math.round(breakdown.total * 100)}%
                              </span>
                              <button
                                onClick={() => shareMatch(coach.id, vacancy.id, breakdown.total)}
                                className="btn-accent rounded-lg px-3 py-1 text-xs font-semibold"
                              >
                                Share this match
                              </button>
                            </div>
                          </div>
                        ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "weighting" && weights && (
        <div className="mt-6 max-w-xl rounded-xl border bg-white p-6">
          <h2 className="font-semibold">Matching loading</h2>
          <p className="mt-1 text-sm text-gray-600">
            Rate how much each criterion counts toward the overall match
            score, from 1 (least important) to 10 (most important).
          </p>
          <label className="mt-4 flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
            <input
              type="checkbox"
              className="mt-1"
              checked={platformSettings?.distance_matching_enabled === true}
              onChange={(e) => toggleDistanceMatching(e.target.checked)}
            />
            <span>
              <strong>Use the real distance between postcodes for geography.</strong> Inside a region a coach chose, nearer scores higher; a nearby club
              just outside it still gets a partial score. In-person mentoring only. One switch for Club 2 Coach and Coach 2 Mentor. Off = regions only, as before.
            </span>
          </label>
          {(Object.keys(weights) as (keyof Club2CoachWeights)[]).map((key) => (
            <div key={key} className="mt-4">
              <div className="flex justify-between text-sm">
                <span className="capitalize">{key === "salary" ? "pay" : key.replace("_", " ")}</span>
                <span>{weights[key]}</span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={weights[key]}
                onChange={(e) => updateWeight(key, Number(e.target.value))}
                className="w-full"
              />
            </div>
          ))}
        </div>
      )}

      {tab === "listings" && (
        <div className="mt-6 flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-4">
            <FilterPills
              value={listingsPaidFilter}
              onChange={setListingsPaidFilter}
              options={[
                { value: "all", label: "All payment statuses" },
                { value: "paid", label: "Paid" },
                { value: "unpaid", label: "Unpaid" },
              ]}
            />
            <FilterPills
              value={listingsDeletedFilter}
              onChange={setListingsDeletedFilter}
              options={[
                { value: "active", label: "Hide deleted" },
                { value: "all", label: "Show deleted" },
              ]}
            />
          </div>

          <div>
            <h2 className="font-semibold">
              Coach listings ({filteredCoachListingsForListingsTab.length} of {coachListings.length})
            </h2>
            <div className="mt-2 flex flex-col gap-2">
              {filteredCoachListingsForListingsTab.map((l) => (
                <div
                  key={l.id}
                  className={`flex items-center justify-between rounded-lg border bg-white p-3 ${l.deleted_at ? "opacity-50" : ""}`}
                >
                  <div>
                    <p className="text-sm font-medium">
                      {people[l.person_id]?.full_name ?? "Unknown"}
                      {l.deleted_at && <span className="ml-2 text-xs font-normal text-red-500">(deleted)</span>}
                    </p>
                    <p className="text-xs text-gray-500">
                      {l.role_sought} · {l.paid ? "Paid" : "Unpaid"} · {l.status}
                    </p>
                  </div>
                  {l.deleted_at ? (
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        onClick={() => restoreListing("club2coach_coach_listings", l.id)}
                        className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                      >
                        Restore
                      </button>
                      <button
                        onClick={() => permanentlyDeleteListing("club2coach_coach_listings", l.id)}
                        className="rounded-lg border border-red-600 bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700"
                      >
                        Delete permanently
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap justify-end gap-2">
                    <button
                      onClick={() => giftIntroductions("club2coach_coach_listings", l.id, people[l.person_id]?.full_name ?? "this coach")}
                      className="rounded-lg border border-purple-200 px-3 py-1.5 text-sm font-semibold text-purple-700 hover:bg-purple-50"
                    >
                      Gift intros
                    </button>
                    <button
                      onClick={() => deleteListing("club2coach_coach_listings", l.id)}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                    >
                      Delete
                    </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="font-semibold">
              Vacancies ({filteredVacanciesForListingsTab.length} of {vacancies.length})
            </h2>
            <div className="mt-2 flex flex-col gap-2">
              {filteredVacanciesForListingsTab.map((v) => (
                <div
                  key={v.id}
                  className={`flex items-center justify-between rounded-lg border bg-white p-3 ${v.deleted_at ? "opacity-50" : ""}`}
                >
                  <div>
                    <p className="text-sm font-medium">
                      {v.club_name} — {v.role_being_recruited}
                      {v.deleted_at && <span className="ml-2 text-xs font-normal text-red-500">(deleted)</span>}
                    </p>
                    <p className="text-xs text-gray-500">
                      {people[v.person_id]?.full_name ?? "Unknown"} ·{" "}
                      {v.is_charity ? "Gifted" : v.paid ? "Paid" : "Unpaid"} · {v.status}
                    </p>
                  </div>
                  {v.deleted_at ? (
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        onClick={() => restoreListing("club2coach_club_vacancies", v.id)}
                        className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                      >
                        Restore
                      </button>
                      <button
                        onClick={() => permanentlyDeleteListing("club2coach_club_vacancies", v.id)}
                        className="rounded-lg border border-red-600 bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700"
                      >
                        Delete permanently
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        onClick={() => giftIntroductions("club2coach_club_vacancies", v.id, v.club_name)}
                        className="rounded-lg border border-purple-200 px-3 py-1.5 text-sm font-semibold text-purple-700 hover:bg-purple-50"
                      >
                        Gift intros
                      </button>
                      <button
                        onClick={() => deleteListing("club2coach_club_vacancies", v.id)}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "clubs" && (() => {
        const q = clubSearch.trim().toLowerCase();
        const visible = clubRows.filter(
          (c) =>
            (clubStateFilter === "all" || c.state === clubStateFilter) &&
            (clubEmailFilter === "all" ||
              (clubEmailFilter === "with" ? !!c.email : clubEmailFilter === "without" ? !c.email : !!c.email && !c.contacted_at && !c.do_not_contact)) &&
            (clubConfFilter === "all" || c.confidence === clubConfFilter) &&
            (!q ||
              c.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) ||
              c.name.toLowerCase().startsWith(q) ||
              (q.length >= 3 && (c.name.toLowerCase().includes(q) || (c.email ?? "").toLowerCase().includes(q) || (c.email2 ?? "").toLowerCase().includes(q))))
        );
        const states = Array.from(new Set(clubRows.map((c) => c.state))).sort();
        const stateSummary = states.map((st) => {
          const inState = clubRows.filter((c) => c.state === st);
          return `${st} ${inState.filter((c) => c.email).length}/${inState.length}`;
        });
        const copyableEmails = Array.from(
          new Set(visible.filter((c) => c.email && !c.do_not_contact).map((c) => (c.email as string).trim()))
        );
        async function copyAllVisible() {
          try {
            await navigator.clipboard.writeText(copyableEmails.join("; "));
            setCopiedAllEmails(true);
            setTimeout(() => setCopiedAllEmails(false), 2000);
          } catch {
            window.prompt("Copy these emails (use BCC):", copyableEmails.join("; "));
          }
        }
        return (
          <div className="mt-6">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={clubSearch}
                onChange={(e) => setClubSearch(e.target.value)}
                placeholder="Search clubs or emails"
                className="rounded-lg border px-3 py-1.5 text-sm"
              />
              <select value={clubStateFilter} onChange={(e) => setClubStateFilter(e.target.value)} className="rounded-lg border px-2 py-1.5 text-sm">
                <option value="all">All states</option>
                {states.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <select value={clubEmailFilter} onChange={(e) => setClubEmailFilter(e.target.value as "all" | "with" | "without" | "uncontacted")} className="rounded-lg border px-2 py-1.5 text-sm">
                <option value="all">All clubs</option>
                <option value="with">With email</option>
                <option value="without">Without email</option>
                <option value="uncontacted">Not yet contacted</option>
              </select>
              <select value={clubConfFilter} onChange={(e) => setClubConfFilter(e.target.value as "all" | "high" | "medium")} className="rounded-lg border px-2 py-1.5 text-sm">
                <option value="all">Any confidence</option>
                <option value="high">High confidence only</option>
                <option value="medium">Medium confidence only</option>
              </select>
              <button
                type="button"
                disabled={copyableEmails.length === 0}
                onClick={copyAllVisible}
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                title="Copies the shown clubs' emails (excluding Do not contact) for pasting into BCC"
              >
                {copiedAllEmails ? "Copied!" : `Copy ${copyableEmails.length} emails (BCC)`}
              </button>
              <p className="text-xs text-gray-500">
                {visible.length} shown · {clubRows.filter((c) => c.email).length} of {clubRows.length} clubs have an email
              </p>
            </div>
            <div className="mt-2">
              {showAddClub ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-white p-2">
                  <input
                    value={newClub.name}
                    onChange={(e) => setNewClub({ ...newClub, name: e.target.value })}
                    placeholder="Club name"
                    className="rounded border border-gray-300 px-2 py-1 text-sm"
                  />
                  <select
                    value={newClub.state}
                    onChange={(e) => setNewClub({ ...newClub, state: e.target.value })}
                    className="rounded border border-gray-300 px-2 py-1 text-sm"
                  >
                    {["VIC", "NSW", "NNSW", "QLD", "SA", "WA", "TAS", "ACT", "NT"].map((st) => (
                      <option key={st}>{st}</option>
                    ))}
                  </select>
                  <input
                    type="email"
                    value={newClub.email}
                    onChange={(e) => setNewClub({ ...newClub, email: e.target.value })}
                    placeholder="Email (optional)"
                    className="rounded border border-gray-300 px-2 py-1 text-sm"
                  />
                  <button type="button" onClick={addClub} className="rounded-lg bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800">
                    Add club
                  </button>
                  <button type="button" onClick={() => setShowAddClub(false)} className="rounded-lg border border-gray-300 px-3 py-1 text-xs text-gray-500 hover:bg-gray-50">
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setShowAddClub(true)} className="text-xs font-semibold text-blue-700 hover:underline">
                  + Add a club that isn&apos;t listed
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] text-gray-400">With email / clubs: {stateSummary.join(" · ")}</p>
            <div className="mt-3 flex flex-col gap-1">
              {visible.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg border bg-white px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {c.name} <span className="text-xs font-normal text-gray-400">{c.state}</span>
                    </p>
                    {c.email ? (
                      <p className="truncate text-xs text-gray-600" title={c.source ?? undefined}>
                        {c.email}
                        {c.confidence && (
                          <span
                            className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                              c.confidence === "high" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {c.confidence}
                          </span>
                        )}
                      </p>
                    ) : (
                      <p className="text-xs italic text-gray-400">No email on file</p>
                    )}
                    {editingEmailId === c.id ? (
                      <div className="mt-1 flex items-center gap-1">
                        <input
                          type="email"
                          autoFocus
                          value={draftEmail}
                          onChange={(e) => setDraftEmail(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveClubEmail(c);
                            if (e.key === "Escape") setEditingEmailId(null);
                          }}
                          placeholder="club@example.com"
                          className="w-56 rounded border border-gray-300 px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => saveClubEmail(c)}
                          className="rounded-lg bg-blue-700 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingEmailId(null)}
                          className="rounded-lg border border-gray-300 px-2 py-1 text-xs text-gray-500 hover:bg-gray-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEmailId(c.id);
                          setDraftEmail(c.email ?? "");
                        }}
                        className="mt-0.5 text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        {c.email ? "Edit email" : "+ Add email"}
                      </button>
                    )}
                    {c.email && editingEmailId !== c.id && (
                      <div className="mt-0.5 text-xs text-gray-600">
                        {editing2Id === c.id ? (
                          <span className="flex items-center gap-1">
                            <input
                              type="email"
                              autoFocus
                              value={draft2}
                              onChange={(e) => setDraft2(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") saveSecondContact(c);
                                if (e.key === "Escape") setEditing2Id(null);
                              }}
                              placeholder="second contact email"
                              className="w-56 rounded border border-gray-300 px-2 py-1 text-xs"
                            />
                            <button type="button" onClick={() => saveSecondContact(c)} className="rounded-lg bg-blue-700 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-800">Save</button>
                            <button type="button" onClick={() => setEditing2Id(null)} className="rounded-lg border border-gray-300 px-2 py-1 text-xs text-gray-500 hover:bg-gray-50">Cancel</button>
                          </span>
                        ) : c.email2 ? (
                          <span className="truncate">
                            <span className="font-semibold text-gray-500">2nd:</span> {c.email2}
                            {c.email2_invited && <span className="ml-2 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800">invited</span>}
                            <button type="button" onClick={() => { setEditing2Id(c.id); setDraft2(c.email2 ?? ""); }} className="ml-2 text-[11px] font-semibold text-blue-700 hover:underline">Edit</button>
                            <button type="button" onClick={() => removeSecondContact(c)} className="ml-2 text-[11px] font-semibold text-red-600 hover:underline">Remove</button>
                          </span>
                        ) : (
                          <button type="button" onClick={() => { setEditing2Id(c.id); setDraft2(""); }} className="text-[11px] font-semibold text-blue-700 hover:underline">+ Add 2nd contact</button>
                        )}
                      </div>
                    )}
                    {editingEmailId !== c.id && (
                      <button
                        type="button"
                        onClick={() => deleteClub(c)}
                        className="ml-3 mt-0.5 text-[11px] font-semibold text-red-600 hover:underline"
                      >
                        Delete club
                      </button>
                    )}
                  </div>
                  {/* Activity pills: own fixed-width column just left of the buttons; empty (a gap) when the club has no activity. */}
                  <div className="hidden w-64 flex-shrink-0 flex-wrap items-center justify-end gap-1 md:flex">
                    {c.activity &&
                      [
                        { n: c.activity.roles, label: "advertised", tip: "Roles advertised", cls: "bg-blue-100 text-blue-800" },
                        { n: c.activity.paid, label: "paid", tip: "Roles paid for", cls: "bg-green-100 text-green-800" },
                        { n: c.activity.matched, label: "matched", tip: "Introductions made", cls: "bg-purple-100 text-purple-800" },
                        { n: c.activity.filled, label: "filled", tip: "Roles filled", cls: "bg-amber-100 text-amber-800" },
                      ]
                        .filter((x) => x.n > 0)
                        .map((x) => (
                          <span key={x.label} title={x.tip} className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${x.cls}`}>
                            {x.n} {x.label}
                          </span>
                        ))}
                  </div>
                  {c.email && (
                    <div className="flex flex-shrink-0 flex-wrap items-center justify-end gap-1">
                      {c.contacted_at && (
                        <span className="text-[10px] text-gray-400">
                          Contacted {new Date(c.contacted_at).toLocaleDateString("en-GB")}
                        </span>
                      )}
                      {c.do_not_contact ? (
                        <button
                          type="button"
                          onClick={() => updateClubContact(c, { do_not_contact: false })}
                          className="rounded-lg border border-red-300 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Do not contact (undo)
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => copyClubEmail(c)}
                            className="rounded-lg border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                          >
                            {copiedClubId === c.id ? "Copied!" : "Copy email"}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateClubContact(c, { contacted_at: c.contacted_at ? null : new Date().toISOString() })}
                            className="rounded-lg border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                          >
                            {c.contacted_at ? "Unmark contacted" : "Mark contacted"}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateClubContact(c, { do_not_contact: true })}
                            className="rounded-lg border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-400 hover:bg-gray-50"
                            title="Opted out — never email this club"
                          >
                            Do not contact
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {tab === "promos" && (
        <div className="mt-6 flex flex-col gap-6">
          <div>
            <h2 className="font-semibold">Free first introductions</h2>
            <p className="mt-1 text-sm text-gray-600">
              {freeClaims.filter((f) => f.key.startsWith("club:") || f.key.startsWith("club-name:")).length} clubs ·{" "}
              {freeClaims.filter((f) => f.key.startsWith("coach-email:")).length} coaches have claimed their free first
              introduction. Granted automatically — one per club (by club) and one per coach (by email and mobile).
            </p>
          </div>
          <div>
            <h2 className="font-semibold">Referral rewards</h2>
            {rewards.length === 0 ? (
              <EmptyState message="No referral rewards yet — they appear when a referred person makes their first payment." />
            ) : (
              <div className="mt-2 flex flex-col gap-1">
                {rewards.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-lg border bg-white px-3 py-2 text-sm">
                    <p>
                      <strong>{people[r.referrer_person_id]?.full_name ?? "Unknown"}</strong> referred{" "}
                      <strong>{people[r.referee_person_id]?.full_name ?? "Unknown"}</strong> ·{" "}
                      {r.credits} credit{r.credits === 1 ? "" : "s"}
                      {r.reason && <span className="text-xs text-gray-500"> · {r.reason}</span>}
                    </p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        r.status === "granted"
                          ? "bg-green-100 text-green-800"
                          : r.status === "pending"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {r.status} · {new Date(r.created_at).toLocaleDateString("en-GB")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "admins" && (
        <div className="mt-6 max-w-xl">
          <div className="rounded-xl border bg-white p-4">
            <h2 className="text-sm font-semibold text-gray-700">Card payments (Stripe)</h2>
            <p className="mt-1 text-xs text-gray-500">
              A platform-wide switch — checked by the payment system itself before it ever
              creates a Stripe checkout, not just a UI toggle. Turning this off removes the "Pay
              with card" option everywhere (Club 2 Coach and Coach 2 Mentor, coaches, clubs, and
              mentors alike); the existing manual "mark as paid" flow keeps working regardless,
              and nobody's already-paid listing is affected either way.
            </p>
            <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={platformSettings?.stripe_payments_enabled ?? true}
                disabled={!isMasterSession}
                onChange={(e) => toggleStripePayments(e.target.checked)}
              />
              Card payments are currently{" "}
              <strong>{platformSettings?.stripe_payments_enabled ?? true ? "enabled" : "disabled"}</strong>
            </label>
            {!isMasterSession && (
              <p className="mt-2 text-xs text-amber-700">This switch is master-only — you can see its current state, but not change it.</p>
            )}
          </div>

          <p className="mt-6 text-sm text-gray-600">
            Anyone with a valid PIN below gets a 2-hour admin session —
            this applies across both Club 2 Coach and Coach 2 Mentor, not
            just this page.
          </p>
          <p className="mt-2 text-sm text-gray-600">
            <strong>Master PINs</strong> can add, edit, revoke, and reset
            other admin PINs. Logging in with a master PIN immediately
            ends every other active admin session, everywhere on the
            platform — the person using it will see a notice next time
            this page checks in (every 30 seconds while it's open).
          </p>

          {!isMasterSession && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              This session isn't using a master PIN, so PIN management is
              read-only for you — you can see the list below, but adding,
              editing, revoking, or resetting is master-only.
            </p>
          )}

          <div className="mt-4 flex flex-col gap-2">
            {adminPins.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-lg border bg-white p-3">
                {editingPinId === p.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      autoFocus
                      value={editingLabelValue}
                      onChange={(e) => setEditingLabelValue(e.target.value)}
                      placeholder="e.g. Sarah"
                      className="flex-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
                    />
                    <button
                      onClick={() => saveLabel(p.id)}
                      className="btn-accent rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      Save
                    </button>
                    <button
                      onClick={() => setEditingPinId(null)}
                      className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <div>
                      <p className="text-sm font-medium">
                        {p.label || "Unlabelled PIN"}
                        {p.is_master && (
                          <span className="ml-2 rounded-full bg-brand-navy px-2 py-0.5 text-xs font-semibold text-white">
                            Master
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        Added {new Date(p.created_at).toLocaleDateString("en-GB")}
                      </p>
                    </div>
                    {isMasterSession && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => startEditingLabel(p)}
                          className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => revokeAdminPin(p.id, p.label)}
                          className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                        >
                          Revoke
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>

          {isMasterSession && (
            <>
              <form onSubmit={addAdminPin} className="mt-6 flex flex-col gap-3 rounded-xl border bg-white p-4">
                <h3 className="text-sm font-semibold">Add a new admin PIN</h3>
                <div>
                  <label className="text-xs font-semibold uppercase text-gray-500">Label (who is this for?)</label>
                  <input
                    value={newPinLabel}
                    onChange={(e) => setNewPinLabel(e.target.value)}
                    placeholder="e.g. Sarah"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-gray-500">6-digit PIN</label>
                  <input
                    required
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="123456"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  className="btn-accent self-start rounded-lg px-5 py-2 text-sm font-semibold"
                >
                  Add admin PIN
                </button>
              </form>

              <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4">
                <h3 className="text-sm font-semibold text-red-900">Full PIN reset</h3>
                <p className="mt-1 text-xs text-red-700">
                  Permanently removes every non-master admin PIN in one
                  go. Master PIN(s) are never touched by this — there's
                  always at least one way back in.
                </p>
                <button
                  onClick={runFullPinReset}
                  className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100"
                >
                  Run full PIN reset
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {tab === "support" && (
        <div className="mt-6 flex flex-col gap-3">
          <FilterPills
            value={supportFilter}
            onChange={setSupportFilter}
            options={[
              { value: "open", label: "Open" },
              { value: "resolved", label: "Resolved" },
              { value: "all", label: "All" },
            ]}
          />
          {filteredSupportQueries.length === 0 ? (
            <EmptyState
              message={
                supportQueries.length === 0
                  ? "No queries or complaints have been submitted."
                  : "Nothing matches this filter."
              }
            />
          ) : (
            filteredSupportQueries.map((q) => (
              <div
                key={q.id}
                className={`rounded-lg border bg-white p-4 ${q.status === "resolved" ? "opacity-60" : ""}`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium">
                      {q.name} <span className="font-normal text-gray-500">&lt;{q.email}&gt;</span>
                    </p>
                    <p className="text-xs text-gray-500">
                      {new Date(q.created_at).toLocaleString("en-GB")}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      q.status === "resolved" ? "bg-gray-100 text-gray-600" : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {q.status === "resolved" ? "Resolved" : "Open"}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{q.message}</p>
                {q.status !== "resolved" && (
                  <button
                    onClick={() => markQueryResolved(q.id)}
                    className="mt-3 rounded-lg border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                  >
                    Mark resolved
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === "invites" && (
        <>
          <InvitationsPanel />
          <ClubInvitationsPanel />
        </>
      )}
      {tab === "announcements" && <AnnouncementsPanel />}
      {tab === "guide" && <AdminGuidePanel />}
      {tab === "map" && (
        <>
          <ClubPostcodePanel onCount={setPostcodeConflicts} />
          <HotSpotMapPanel />
        </>
      )}

      {tab === "payments" && (
        <div className="mt-6 flex flex-col gap-3">
          {(() => {
            const paid = payments.filter((p) => p.status !== "refunded");
            const refunded = payments.filter((p) => p.status === "refunded");
            const total = paid.reduce((n, p) => n + Number(p.amount_aud), 0);
            const refundedTotal = refunded.reduce((n, p) => n + Number(p.amount_aud), 0);
            const money = (n: number) => `$${n.toFixed(2)}`;
            return (
              <>
                <p className="text-sm text-gray-600">
                  {paid.length} payment{paid.length === 1 ? "" : "s"} · <strong>{money(total)} AUD</strong> received
                  {refunded.length > 0 && ` · ${refunded.length} refunded (${money(refundedTotal)})`}
                  {" · both products"}
                </p>
                {payments.length === 0 && <p className="text-sm text-gray-500">No payments yet.</p>}
                {payments.map((p) => {
                  const who = people[p.person_id];
                  return (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-3">
                      <div>
                        <p className="text-sm font-medium">{who?.full_name ?? "Unknown person"}</p>
                        <p className="text-xs text-gray-500">
                          {who?.email} · {p.product === "club2coach" ? "Club 2 Coach" : "Coach 2 Mentor"} {p.role} ·{" "}
                          {p.stripe_session_id ? "Card (Stripe)" : "Marked paid by admin"} ·{" "}
                          {new Date(p.created_at).toLocaleDateString("en-GB")}
                        </p>
                        {p.notes && <p className="text-xs text-gray-400">{p.notes}</p>}
                      </div>
                      <div className="text-right">
                        <p className={`text-sm font-semibold ${p.status === "refunded" ? "text-gray-400 line-through" : ""}`}>
                          {money(Number(p.amount_aud))}
                        </p>
                        {p.status === "refunded" && <p className="text-xs text-red-600">Refunded</p>}
                      </div>
                    </div>
                  );
                })}
              </>
            );
          })()}
        </div>
      )}

      {tab === "people" && (
        <div className="mt-6 flex flex-col gap-2">
          <p className="text-sm text-gray-600">
            {allPeople.length} total · {newSignupsCount} signed up in the last 24 hours
          </p>
          {(() => {
            const rolesOf = (id: string) => ({
              coach: coachListings.some((l) => l.person_id === id && !l.deleted_at),
              seeker: c2mCoachListings.some((l) => l.person_id === id && !l.deleted_at),
              club: vacancies.some((v) => v.person_id === id && !v.deleted_at),
              mentor: c2mMentorListings.some((m) => m.person_id === id && !m.deleted_at),
            });
            const hadDeleted = (id: string) =>
              coachListings.some((l) => l.person_id === id && l.deleted_at) ||
              c2mCoachListings.some((l) => l.person_id === id && l.deleted_at) ||
              vacancies.some((v) => v.person_id === id && v.deleted_at) ||
              c2mMentorListings.some((m) => m.person_id === id && m.deleted_at);
            const kinds = (id: string) => {
              const r = rolesOf(id);
              const live = r.coach || r.seeker || r.club || r.mentor;
              return { coach: r.coach || r.seeker, club: r.club, mentor: r.mentor, deleted: !live && hadDeleted(id), none: !live && !hadDeleted(id) };
            };
            const count = (k: "coach" | "club" | "mentor" | "none" | "deleted") => allPeople.filter((p) => kinds(p.id)[k]).length;
            return (
              <div className="flex flex-wrap gap-2">
                {([
                  ["all", `All (${allPeople.length})`],
                  ["coach", `Coaches (${count("coach")})`],
                  ["club", `Clubs (${count("club")})`],
                  ["mentor", `Mentors (${count("mentor")})`],
                  ["none", `No profile yet (${count("none")})`],
                  ["deleted", `Deleted profile (${count("deleted")})`],
                ] as const).map(([v, label]) => (
                  <button
                    key={v}
                    onClick={() => setPeopleFilter(v)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      peopleFilter === v ? "bg-gray-800 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            );
          })()}
          {allPeople.filter((p) => {
            if (peopleFilter === "all") return true;
            const coach = coachListings.some((l) => l.person_id === p.id && !l.deleted_at) || c2mCoachListings.some((l) => l.person_id === p.id && !l.deleted_at);
            const club = vacancies.some((v) => v.person_id === p.id && !v.deleted_at);
            const mentor = c2mMentorListings.some((m) => m.person_id === p.id && !m.deleted_at);
            if (peopleFilter === "coach") return coach;
            if (peopleFilter === "club") return club;
            if (peopleFilter === "mentor") return mentor;
            const live = coach || club || mentor;
            const hadDel =
              coachListings.some((l) => l.person_id === p.id && l.deleted_at) ||
              c2mCoachListings.some((l) => l.person_id === p.id && l.deleted_at) ||
              vacancies.some((v) => v.person_id === p.id && v.deleted_at) ||
              c2mMentorListings.some((m) => m.person_id === p.id && m.deleted_at);
            return peopleFilter === "deleted" ? !live && hadDel : !live && !hadDel;
          }).map((p) => {
            const roleBadges: { label: string; cls: string; border: string }[] = [];
            if (coachListings.some((l) => l.person_id === p.id && !l.deleted_at)) roleBadges.push({ label: "Coach", cls: "bg-blue-100 text-blue-700", border: "#2563eb" });
            if (c2mCoachListings.some((l) => l.person_id === p.id && !l.deleted_at)) roleBadges.push({ label: "Seeking mentor", cls: "bg-sky-100 text-sky-700", border: "#0ea5e9" });
            if (vacancies.some((v) => v.person_id === p.id && !v.deleted_at)) roleBadges.push({ label: "Club", cls: "bg-orange-100 text-orange-700", border: "#ea580c" });
            if (c2mMentorListings.some((m) => m.person_id === p.id && !m.deleted_at)) roleBadges.push({ label: "Mentor", cls: "bg-green-100 text-green-700", border: "#16a34a" });
            if (roleBadges.length === 0) {
              const hadDel =
                coachListings.some((l) => l.person_id === p.id && l.deleted_at) ||
                c2mCoachListings.some((l) => l.person_id === p.id && l.deleted_at) ||
                vacancies.some((v) => v.person_id === p.id && v.deleted_at) ||
                c2mMentorListings.some((m) => m.person_id === p.id && m.deleted_at);
              roleBadges.push(hadDel ? { label: "Deleted profile", cls: "bg-gray-800 text-white", border: "#111827" } : { label: "No profile yet", cls: "bg-gray-200 text-gray-600", border: "#9ca3af" });
            }
            const isNew = Date.now() - new Date(p.created_at).getTime() < 24 * 60 * 60 * 1000;
            const isExpanded = expandedPersonId === p.id;
            const activity = isExpanded ? activityForPerson(p.id) : null;
            const hasAnyListing =
              coachListings.some((l) => l.person_id === p.id) ||
              vacancies.some((v) => v.person_id === p.id) ||
              c2mCoachListings.some((l) => l.person_id === p.id) ||
              c2mMentorListings.some((m) => m.person_id === p.id);
            return (
              <div key={p.id} className="rounded-lg border border-l-4 bg-white" style={{ borderLeftColor: roleBadges[0].border }}>
                <div className="flex w-full items-center justify-between p-3">
                  <button
                    type="button"
                    onClick={() => setExpandedPersonId(isExpanded ? null : p.id)}
                    disabled={!hasAnyListing}
                    className="flex flex-1 items-center justify-between text-left disabled:cursor-default"
                  >
                    <div>
                      <p className="text-sm font-medium">
                        {p.full_name}
                        {roleBadges.map((b) => (
                          <span key={b.label} className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${b.cls}`}>
                            {b.label}
                          </span>
                        ))}
                        {isNew && (
                          <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">
                            New
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        {p.email} · {p.mobile} · {p.region ?? "No region set"}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <p className="text-xs text-gray-400">
                        Joined {new Date(p.created_at).toLocaleDateString("en-GB")}
                      </p>
                      {hasAnyListing && (
                        <span className="text-xs font-semibold text-gray-400">{isExpanded ? "▲" : "▼"}</span>
                      )}
                    </div>
                  </button>
                  {isMasterSession && (
                    <button
                      type="button"
                      onClick={() => deletePerson(p.id, p.full_name)}
                      className="ml-3 shrink-0 rounded-lg border border-red-200 px-2 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      Delete
                    </button>
                  )}
                </div>

                {isExpanded && activity && (
                  <div className="border-t bg-gray-50 p-3">
                    {activity.coachSide.length === 0 &&
                      activity.clubSide.length === 0 &&
                      activity.c2mCoachSide.length === 0 &&
                      activity.c2mMentorSide.length === 0 && (
                        <p className="text-xs text-gray-500">No listings for this person.</p>
                      )}

                    {activity.coachSide.map(({ listing, matches }) => (
                      <div key={listing.id} className="mb-3 last:mb-0 rounded-lg border border-gray-200 bg-white p-2">
                        <p className="text-xs font-semibold uppercase text-gray-500">
                          Club2Coach — coach seeking a club ({listing.role_sought})
                        </p>
                        <div className="mt-1 flex flex-col gap-0.5">
                          <DetailLine label="Status" value={`${listing.status}${listing.paid ? "" : " · unpaid"}`} />
                          <DetailLine
                            label="Indicative pay"
                            value={formatSalaryRange(listing.salary_min, listing.salary_max, listing.salary_negotiable)}
                          />
                          <DetailLine label="Ability levels" value={listing.ability_levels.join(", ")} />
                          <DetailLine label="Competition levels" value={listing.preferred_competition_levels.join(", ")} />
                          <DetailLine label="Age groups" value={listing.preferred_age_groups.join(", ")} />
                          <DetailLine label="Preferred regions" value={listing.preferred_regions.join(", ")} />
                          <DetailLine label="Open to relocating" value={listing.open_to_relocating ? "Yes" : undefined} />
                          <DetailLine label="Overview" value={listing.overview} />
                          <DetailLine label="Admin notes" value={listing.notes} />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-gray-500">Matched clubs</p>
                        {matches.length === 0 ? (
                          <p className="mt-1 text-xs text-gray-400">No clubs matched yet.</p>
                        ) : (
                          <div className="mt-1 flex flex-col gap-1">
                            {matches.map(({ share, vacancy }) => (
                              <div
                                key={share.id}
                                className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs"
                              >
                                <span>
                                  {vacancy.club_name} — {vacancy.role_being_recruited}
                                  {vacancy.state && ` (${STATE_LABELS[vacancy.state]})`}
                                </span>
                                <span className="flex items-center gap-2 text-gray-500">
                                  <span
                                    className={`rounded-full px-2 py-0.5 font-medium ${
                                      share.status === "approved"
                                        ? "bg-green-100 text-green-700"
                                        : "bg-blue-100 text-blue-700"
                                    }`}
                                  >
                                    {share.status}
                                  </span>
                                  {share.score != null && `${Math.round(share.score * 100)}%`}
                                  {new Date(share.shared_at).toLocaleDateString("en-GB")}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}

                    {activity.clubSide.map(({ vacancy, matches }) => (
                      <div key={vacancy.id} className="mb-3 last:mb-0 rounded-lg border border-gray-200 bg-white p-2">
                        <p className="text-xs font-semibold uppercase text-gray-500">
                          Club2Coach — club recruiting ({vacancy.club_name}: {vacancy.role_being_recruited})
                        </p>
                        <div className="mt-1 flex flex-col gap-0.5">
                          <DetailLine
                            label="Status"
                            value={`${vacancy.status}${vacancy.is_charity ? " · gifted" : vacancy.paid ? "" : " · unpaid"}`}
                          />
                          {vacancy.pack_discounted && (
                            <DetailLine
                              label="Pricing"
                              value={`Discounted pack · terms accepted ${vacancy.price_terms_accepted_at ? new Date(vacancy.price_terms_accepted_at).toLocaleDateString("en-GB") : "— not recorded"}${vacancy.peak_topped_up ? " · topped up" : ""}`}
                            />
                          )}
                          <DetailLine
                            label="Indicative pay"
                            value={formatSalaryRange(vacancy.salary_min, vacancy.salary_max, vacancy.salary_negotiable)}
                          />
                          <DetailLine label="Competition level" value={vacancy.competition_level} />
                          <DetailLine
                            label="Age group"
                            value={vacancy.age_group_max ? `${vacancy.age_group}–${vacancy.age_group_max}` : vacancy.age_group}
                          />
                          <DetailLine label="Region" value={vacancy.region} />
                          <DetailLine label="Required accreditation" value={vacancy.required_accreditation} />
                          <DetailLine label="Overview" value={vacancy.overview} />
                          <DetailLine label="Admin notes" value={vacancy.notes} />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-gray-500">Matched coaches</p>
                        {matches.length === 0 ? (
                          <p className="mt-1 text-xs text-gray-400">No coaches matched yet.</p>
                        ) : (
                          <div className="mt-1 flex flex-col gap-1">
                            {matches.map(({ share, coachPerson }) => (
                              <div
                                key={share.id}
                                className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs"
                              >
                                <span>{coachPerson?.full_name ?? "Unknown coach"}</span>
                                <span className="flex items-center gap-2 text-gray-500">
                                  <span
                                    className={`rounded-full px-2 py-0.5 font-medium ${
                                      share.status === "approved"
                                        ? "bg-green-100 text-green-700"
                                        : "bg-blue-100 text-blue-700"
                                    }`}
                                  >
                                    {share.status}
                                  </span>
                                  {share.score != null && `${Math.round(share.score * 100)}%`}
                                  {new Date(share.shared_at).toLocaleDateString("en-GB")}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}

                    {activity.c2mCoachSide.map(({ listing, requests }) => (
                      <div key={listing.id} className="mb-3 last:mb-0 rounded-lg border border-gray-200 bg-white p-2">
                        <p className="text-xs font-semibold uppercase text-gray-500">
                          Coach2Mentor — coach seeking a mentor
                        </p>
                        <div className="mt-1 flex flex-col gap-0.5">
                          <DetailLine label="Status" value={`${listing.status}${listing.paid ? "" : " · unpaid"}`} />
                          <DetailLine label="Career stage" value={listing.current_career_stage} />
                          <DetailLine label="Availability" value={listing.availability} />
                          <DetailLine label="Support areas" value={listing.support_areas.join(", ")} />
                          <DetailLine label="Preferred regions" value={listing.preferred_regions.join(", ")} />
                          <DetailLine label="Budget" value={formatSalaryRange(listing.budget_min, listing.budget_max)} />
                          <DetailLine label="Goals" value={listing.goals} />
                          <DetailLine label="Admin notes" value={listing.notes} />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-gray-500">Matched mentors</p>
                        {requests.length === 0 ? (
                          <p className="mt-1 text-xs text-gray-400">No mentors matched yet.</p>
                        ) : (
                          <div className="mt-1 flex flex-col gap-1">
                            {requests.map(({ request, mentorPerson }) => (
                              <div
                                key={request.id}
                                className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs"
                              >
                                <span>{mentorPerson?.full_name ?? "Unknown mentor"}</span>
                                <span className="flex items-center gap-2 text-gray-500">
                                  {requestStatusBadge(request.status)}
                                  {request.score != null && `${Math.round(request.score * 100)}%`}
                                  {new Date(request.created_at).toLocaleDateString("en-GB")}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}

                    {activity.c2mMentorSide.map(({ listing, requests }) => (
                      <div key={listing.id} className="mb-3 last:mb-0 rounded-lg border border-gray-200 bg-white p-2">
                        <p className="text-xs font-semibold uppercase text-gray-500">Coach2Mentor — mentor</p>
                        <div className="mt-1 flex flex-col gap-0.5">
                          <DetailLine
                            label="Status"
                            value={`${listing.status}${listing.paid ? "" : " · unpaid"}${listing.currently_open ? "" : " · closed to new mentees"}`}
                          />
                          <DetailLine label="Licence" value={listing.licence} />
                          <DetailLine label="Career stage" value={listing.career_stage} />
                          <DetailLine label="Availability" value={listing.availability} />
                          <DetailLine label="Specialisms" value={listing.specialisms.join(", ")} />
                          <DetailLine label="Regions served" value={listing.regions_served.join(", ")} />
                          <DetailLine label="Capacity" value={listing.max_mentees != null ? `${listing.max_mentees} mentees/year` : undefined} />
                          <DetailLine
                            label="Rate"
                            value={
                              listing.rate_type === "free"
                                ? "Free"
                                : listing.rate_amount != null
                                  ? `$${listing.rate_amount}${listing.rate_unit ? ` ${listing.rate_unit}` : ""}${listing.rate_negotiable ? " (negotiable)" : ""}`
                                  : undefined
                            }
                          />
                          <DetailLine label="Bio" value={listing.bio} />
                          <DetailLine label="Intro video" value={listing.intro_video_url} />
                          <DetailLine label="Admin notes" value={listing.notes} />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-gray-500">Matched coaches</p>
                        {requests.length === 0 ? (
                          <p className="mt-1 text-xs text-gray-400">No coaches matched yet.</p>
                        ) : (
                          <div className="mt-1 flex flex-col gap-1">
                            {requests.map(({ request, coachPerson }) => (
                              <div
                                key={request.id}
                                className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs"
                              >
                                <span>{coachPerson?.full_name ?? "Unknown coach"}</span>
                                <span className="flex items-center gap-2 text-gray-500">
                                  {requestStatusBadge(request.status)}
                                  {request.score != null && `${Math.round(request.score * 100)}%`}
                                  {new Date(request.created_at).toLocaleDateString("en-GB")}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Club2CoachAdminPage() {
  return (
    <PinGate>
      <Club2CoachAdmin />
    </PinGate>
  );
}
