// POST /api/account/delete  { confirm: "DELETE" }
// Lets a signed-in person delete their own account. The database function erase_my_account()
// identifies the caller from their session, so nobody can erase anyone else. No payment
// history -> everything is deleted; otherwise details are anonymised and the payment records
// are kept. Then mentor evidence files are removed and the login is deleted (or blocked).
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isRateLimited } from "@/lib/server/rateLimit";

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return NextResponse.json({ ok: false, error: "Please sign in first." }, { status: 401 });

  const { confirm } = (await req.json().catch(() => ({}))) as { confirm?: string };
  if (confirm !== "DELETE") {
    return NextResponse.json({ ok: false, error: 'Type DELETE to confirm.' }, { status: 400 });
  }
  if (await isRateLimited(supabase, "delete-account", 5, 3600)) {
    return NextResponse.json({ ok: false, error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const service = createServiceClient();
  const { data: person } = await service.from("people").select("id, user_id").eq("user_id", user.id).maybeSingle();
  if (!person) return NextResponse.json({ ok: false, error: "Account not found." }, { status: 404 });

  // Gather what we need BEFORE the database rows are changed.
  const { data: mentorRows } = await service
    .from("coach2mentor_mentor_listings")
    .select("accreditation_evidence_path")
    .eq("person_id", person.id);
  const paths = (mentorRows ?? []).map((r) => r.accreditation_evidence_path).filter((p): p is string => !!p);

  const { data: outcome, error } = await supabase.rpc("erase_my_account");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });

  const problems: string[] = [];
  if (paths.length) {
    const { error: rmErr } = await service.storage.from("mentor-evidence").remove(paths);
    if (rmErr) problems.push(`evidence files not removed: ${rmErr.message}`);
  }
  if (outcome === "deleted") {
    const { error: delErr } = await service.auth.admin.deleteUser(person.user_id);
    if (delErr) problems.push(`login not deleted: ${delErr.message}`);
  } else {
    const { error: updErr } = await service.auth.admin.updateUserById(person.user_id, {
      email: `deleted-${person.id}@deleted.invalid`,
      ban_duration: "876000h",
    });
    if (updErr) problems.push(`login not blocked: ${updErr.message}`);
  }
  if (problems.length) console.error("delete-account follow-up problems:", person.id, problems);

  return NextResponse.json({ ok: true, outcome });
}
