"use client";

import { isValidEmail, isValidMobile, isValidName, cleanName, tidyMobile, EMAIL_ERROR, MOBILE_ERROR, NAME_ERROR } from "@/lib/validate";
import { safeNext } from "@/lib/safeNext";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import AuthGuard from "@/components/AuthGuard";
import { createClient } from "@/lib/supabase/client";
import { REGIONS_BY_STATE, STATE_LABELS, ACCREDITATION_LEVELS, GENDER_OPTIONS } from "@/lib/constants";
import type { Person } from "@/types/database";
import { notifyAdmin, notifySelf } from "@/lib/notify";
import { FieldMsg, missingCls, scrollToField, type Missing } from "@/components/FieldMsg";
import DeleteAccountCard from "@/components/DeleteAccountCard";
import { isValidPostcode, POSTCODE_FINDER_URL } from "@/lib/postcode";

function ProfileForm() {
  const router = useRouter();
  const supabase = createClient();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false); // true once a detail has been changed since the last save
  const [existing, setExisting] = useState<Person | null>(null);

  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [gender, setGender] = useState("");
  const [region, setRegion] = useState("");
  const [postcode, setPostcode] = useState("");
  const [currentLicence, setCurrentLicence] = useState(""); // no silent default: it must be chosen
  const [missing, setMissing] = useState<Missing>(null);
  const [mobileWarning, setMobileWarning] = useState(false);
  const [referralCode, setReferralCode] = useState("");

  const [hasClub2CoachListing, setHasClub2CoachListing] = useState(false);
  const [hasCoach2MentorListing, setHasCoach2MentorListing] = useState(false);
  // True once they've started ANY role profile (coach, club or mentor). Until then nobody can match them.
  const [hasAnyRoleProfile, setHasAnyRoleProfile] = useState(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("cim_ref");
      if (saved) setReferralCode(saved);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function load() {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user?.email) setEmail(user.email);

    const { data } = await supabase
      .from("people")
      .select("*")
      .eq("user_id", user?.id)
      .maybeSingle();

    if (data) {
      const p = data as Person;
      setExisting(p);
      setFullName(p.full_name);
      setMobile(tidyMobile(p.mobile)); // older numbers with spaces or +61 become 10 digits
      setEmail(p.email);
      setGender(p.gender ?? "");
      setRegion(p.region ?? "");
      setPostcode(p.postcode ?? "");
      setCurrentLicence(p.current_licence ?? "");

      const [{ data: c2c }, { data: c2m }] = await Promise.all([
        supabase
          .from("club2coach_coach_listings")
          .select("id")
          .eq("person_id", p.id)
          .is("deleted_at", null)
          .limit(1)
          .maybeSingle(), // a coach can now hold several listings, so ask for one rather than expect exactly one
        supabase
          .from("coach2mentor_coach_listings")
          .select("id")
          .eq("person_id", p.id)
          .is("deleted_at", null)
          .maybeSingle(),
      ]);
      setHasClub2CoachListing(Boolean(c2c));
      setHasCoach2MentorListing(Boolean(c2m));
      const [{ data: vac }, { data: men }] = await Promise.all([
        supabase.from("club2coach_club_vacancies").select("id").eq("person_id", p.id).is("deleted_at", null).limit(1).maybeSingle(),
        supabase.from("coach2mentor_mentor_listings").select("id").eq("person_id", p.id).is("deleted_at", null).limit(1).maybeSingle(),
      ]);
      setHasAnyRoleProfile(Boolean(c2c || c2m || vac || men));
    }
    setLoading(false);
  }

  // Soft, non-blocking check: does this mobile number already belong
  // to a different account? Never says whose — just flags it, so a
  // genuinely shared family number doesn't get anyone locked out.
  async function checkMobile(value: string) {
    if (!value.trim()) {
      setMobileWarning(false);
      return;
    }
    const { data } = await supabase.rpc("is_mobile_registered", {
      check_mobile: value,
      exclude_person_id: existing?.id ?? null,
    });
    setMobileWarning(Boolean(data));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const issue = (id: string, msg: string) => {
      setMissing({ id, msg });
      scrollToField(id);
    };
    if (!isValidName(fullName)) return issue("f-name", NAME_ERROR);
    if (!isValidMobile(mobile)) return issue("f-mobile", MOBILE_ERROR);
    if (!isValidEmail(email)) return issue("f-email", EMAIL_ERROR);
    if (!isValidPostcode(postcode)) return issue("f-postcode", "Please enter your 4-digit postcode.");
    if (!region) return issue("f-region", "Please choose your region. It's used to match you with people nearby.");
    if (!currentLicence) return issue("f-licence", "Please choose your current coaching accreditation (None / In Progress if you don't hold one). It decides which roles you can be matched with.");
    setSaving(true);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setError("You need to be logged in.");
      setSaving(false);
      return;
    }

    const payload = {
      user_id: user.id,
      full_name: fullName,
      mobile,
      email,
      gender: gender || null,
      region: region || null,
      postcode: postcode.trim(),
      current_licence: currentLicence,
    };

    // upsert rather than insert/update: this is the safe fix for a
    // real bug users hit — if a profile already exists but the page's
    // local state hadn't caught up (e.g. saved once, no clear
    // confirmation shown, saved again), a plain insert would fail with
    // a "duplicate key" error instead of just updating the row. Upsert
    // keyed on user_id makes saving idempotent — safe to click twice.
    const wasNewSignup = !existing;

    const { data: saved, error: saveError } = await supabase
      .from("people")
      .upsert(payload, { onConflict: "user_id" })
      .select()
      .single();

    if (saveError) {
      setError(saveError.message);
      setSaving(false);
      return;
    }

    setExisting(saved as Person);
    setSavedMessage("Profile saved.");
    setDirty(false);
    setTimeout(() => setSavedMessage(null), 3000);
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (wasNewSignup && referralCode.trim()) {
      // Best effort — a bad/expired code must never block the signup.
      await supabase.rpc("apply_referral_code", { input_code: referralCode.trim() });
      try {
        localStorage.removeItem("cim_ref");
      } catch {
        /* ignore */
      }
    }

    if (wasNewSignup) {
      notifyAdmin(
        `New signup: ${fullName}`,
        `Someone has just signed up to Coach In Mind.\n\nName: ${fullName}\nEmail: ${email}\nMobile: ${mobile}\nRegion: ${region || "not set"} · Accreditation: ${currentLicence}`
      );
      // Pick the welcome email from the page they signed up from (generic if unknown).
      const from = next ?? "";
      notifySelf(
        from.startsWith("/club2coach/club")
          ? "signup_club"
          : from.startsWith("/club2coach/coach") || from.startsWith("/coach2mentor/coach")
            ? "signup_coach"
            : from.startsWith("/coach2mentor/mentor")
              ? "signup_mentor"
              : "signup"
      );
    }

    if (next) {
      router.push(next);
    } else {
      setSaving(false);
    }
  }

  if (loading) return <p className="p-6 text-sm text-gray-500">Loading…</p>;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-bold">Your Coach In Mind profile</h1>
      <p className="mt-1 text-sm text-gray-600">
        This is your shared identity — the same details are used whether
        you're a coach, a club, or a mentor, across both Club 2 Coach and
        Coach 2 Mentor. Each role you take on is still activated (and paid
        for) separately.
      </p>

      <form noValidate onSubmit={handleSubmit} onChange={() => { setDirty(true); setMissing(null); }} className="mt-6 flex flex-col gap-4 rounded-xl border bg-white p-6">
        <div className="grid grid-cols-2 gap-4">
          <div id="f-name" className={`p-1 ${missingCls(missing, "f-name")}`}>
            <label className="text-xs font-semibold uppercase text-gray-500">Full name *</label>
            <input
              value={fullName}
              onChange={(e) => setFullName(cleanName(e.target.value))}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
            />
            <FieldMsg missing={missing} id="f-name" />
          </div>
          <div id="f-mobile" className={`p-1 ${missingCls(missing, "f-mobile")}`}>
            <label className="text-xs font-semibold uppercase text-gray-500">Mobile *</label>
            <input
              value={mobile}
              type="tel"
              inputMode="numeric"
              maxLength={11}
              placeholder="10 digits, e.g. 0412345678"
              onChange={(e) => setMobile(tidyMobile(e.target.value))}
              onBlur={(e) => checkMobile(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
            />
            {mobileWarning && (
              <p className="mt-1 text-xs text-amber-700">
                This mobile number is already linked to another Coach In
                Mind account. If that's you, log in with your original
                account instead — you can still save, but duplicate
                accounts can't be merged later.
              </p>
            )}
            <FieldMsg missing={missing} id="f-mobile" />
          </div>
        </div>

        <div id="f-email" className={`p-1 ${missingCls(missing, "f-email")}`}>
          <label className="text-xs font-semibold uppercase text-gray-500">Email *</label>
          <input
            type="email"
            value={email}
            readOnly
            title="This is your sign-in email. It can't be changed here."
            className="mt-1 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-gray-600"
          />
          <p className="mt-1 text-xs text-gray-500">This is your sign-in email, and it's where we send match and payment emails.</p>
          <FieldMsg missing={missing} id="f-email" />
        </div>

        {!existing && (
          <div>
            <label className="text-xs font-semibold uppercase text-gray-500">Referral code (optional)</label>
            <input
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
              placeholder="e.g. 7K2QX9A"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold uppercase text-gray-500">Gender</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
            >
              <option value="">Select…</option>
              {GENDER_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div id="f-postcode" className={`p-1 ${missingCls(missing, "f-postcode")}`}>
            <label className="text-xs font-semibold uppercase text-gray-500">Postcode *</label>
            <input
              value={postcode}
              onChange={(e) => setPostcode(e.target.value.replace(/\D/g, "").slice(0, 4))}
              inputMode="numeric"
              maxLength={4}
              placeholder="e.g. 3000"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
            />
            <p className="mt-1 text-xs text-gray-500">
              Where you live or coach. Don&apos;t know it?{" "}
              <a href={POSTCODE_FINDER_URL} target="_blank" rel="noopener noreferrer" className="underline">
                Find a postcode
              </a>
              .
            </p>
            <FieldMsg missing={missing} id="f-postcode" />
          </div>
          <div id="f-region" className={`p-1 ${missingCls(missing, "f-region")}`}>
            <label className="text-xs font-semibold uppercase text-gray-500">Region *</label>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
            >
              <option value="">Select…</option>
              {Object.entries(REGIONS_BY_STATE).map(([st, list]) => (
                <optgroup key={st} label={STATE_LABELS[st] ?? st}>
                  {list.map((r) => (
                    <option key={`${st}-${r}`} value={r}>
                      {r}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <FieldMsg missing={missing} id="f-region" />
          </div>
        </div>

        <div id="f-licence" className={`p-1 ${missingCls(missing, "f-licence")}`}>
          <label className="text-xs font-semibold uppercase text-gray-500">
            Current coaching accreditation *
          </label>
          <select
            value={currentLicence}
            onChange={(e) => setCurrentLicence(e.target.value)}
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
          >
            <option value="">Select…</option>
            {ACCREDITATION_LEVELS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <FieldMsg missing={missing} id="f-licence" />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {savedMessage && <p className="text-sm font-medium text-green-600">✓ {savedMessage}</p>}

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-brand-navy px-4 py-2 font-semibold text-white hover:bg-brand-navyLight disabled:opacity-50"
        >
          {saving ? "Saving…" : existing ? (dirty ? "Save details" : "✓ Details saved") : "Create profile"}
        </button>
      </form>

      {existing && !next && hasClub2CoachListing && hasCoach2MentorListing && (
        <div className="mt-8 rounded-xl border bg-white p-6">
          <h2 className="font-semibold">One pool of introductions, both products</h2>
          <p className="mt-1 text-sm text-gray-600">
            Your introductions are shared across Club 2 Coach and Coach 2 Mentor. Buy a package on
            either side and use it wherever the best match turns up — there&apos;s nothing to split.
          </p>
        </div>
      )}

      {existing && !next && !hasAnyRoleProfile && (
        <div className="mt-8 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">One more step — you can&apos;t be matched yet</p>
          <p className="mt-1">
            Your details are saved, but we can only match you once you&apos;ve set up a coach, club or mentor profile. Without one,
            nobody can find you and you won&apos;t be put forward for anything. Choose an option below to finish setting up.
          </p>
        </div>
      )}

      {existing && !next && (
        <div className="mt-8 rounded-xl border bg-white p-6">
          <h2 className="font-semibold">What would you like to do?</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              href="/club2coach/coach"
              className="rounded-lg border border-brand-goldLight bg-brand-goldLight/10 p-3 text-sm font-medium hover:bg-brand-goldLight/20"
            >
              <strong className="underline">Find</strong> a coaching role (Club 2 Coach)
            </Link>
            <Link
              href="/club2coach/club"
              className="rounded-lg border border-brand-goldLight bg-brand-goldLight/10 p-3 text-sm font-medium hover:bg-brand-goldLight/20"
            >
              <strong className="underline">Advertise</strong> a vacancy (Club 2 Coach)
            </Link>
            <Link
              href="/coach2mentor/coach"
              className="rounded-lg border border-brand-navy bg-brand-navy/5 p-3 text-sm font-medium hover:bg-brand-navy/10"
            >
              <strong className="underline">Find</strong> a mentor (Coach 2 Mentor)
            </Link>
            <Link
              href="/coach2mentor/mentor"
              className="rounded-lg border border-brand-navy bg-brand-navy/5 p-3 text-sm font-medium hover:bg-brand-navy/10"
            >
              <strong className="underline">Become</strong> a mentor (Coach 2 Mentor)
            </Link>
          </div>
        </div>
      )}
      <DeleteAccountCard />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <AuthGuard>
      <Suspense fallback={<p className="p-6">Loading…</p>}>
        <ProfileForm />
      </Suspense>
    </AuthGuard>
  );
}
