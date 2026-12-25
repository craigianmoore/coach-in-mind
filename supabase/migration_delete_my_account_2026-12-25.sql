-- NOTE: anonymising used to set mobile to 'deleted-xxxxxxxx', which the people validation trigger
-- (exactly 10 digits) rejects, so deleting anyone with payment history failed. Both functions below
-- now use a valid 10-digit placeholder.
-- Self-service "Delete my account".
-- Same rules as admin_erase_person: a person with no payment history is deleted outright;
-- a person who has paid is anonymised so the payments ledger stays intact. The caller can
-- only ever erase themselves (identified from their session), and admins are refused so an
-- admin can't lock themselves out by accident (ask CIM to remove an admin).
-- The API route /api/account/delete then removes mentor evidence files and the login.
begin;

create or replace function erase_my_account()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := my_person_id();
  has_payments boolean;
begin
  if me is null then
    raise exception 'Not signed in.';
  end if;
  if is_admin_caller() then
    raise exception 'Admin accounts can''t be deleted here. Contact the Coach In Mind team.';
  end if;

  select exists(select 1 from payments where person_id = me) into has_payments;

  update payments set marked_by_person_id = null where marked_by_person_id = me;

  if not has_payments then
    delete from people where id = me;
    return 'deleted';
  end if;

  update club2coach_coach_listings set deleted_at = coalesce(deleted_at, now()) where person_id = me;
  update club2coach_club_vacancies set deleted_at = coalesce(deleted_at, now()) where person_id = me;
  update coach2mentor_coach_listings set deleted_at = coalesce(deleted_at, now()) where person_id = me;
  update coach2mentor_mentor_listings
     set deleted_at = coalesce(deleted_at, now()),
         bio = null, notes = null, intro_video_url = null, fa_number = null,
         accreditation_evidence_path = null, accreditation_evidence_filename = null,
         accreditation_evidence_uploaded_at = null
   where person_id = me;

  update support_queries
     set name = 'Deleted user', email = 'deleted@deleted.invalid', message = '[removed at the user''s request]'
   where person_id = me;

  update people
     set full_name = 'Deleted user',
         mobile = lpad(abs(hashtext(id::text)::bigint)::text, 10, '0'),
         email = 'deleted-' || id::text || '@deleted.invalid',
         gender = null, region = null, current_licence = null, postcode = null
   where id = me;

  return 'anonymised';
end;
$$;
revoke all on function erase_my_account() from public, anon;
grant execute on function erase_my_account() to authenticated;

create or replace function admin_erase_person(target_person_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  has_payments boolean;
begin
  if not is_master_caller() then
    raise exception 'Only a master PIN can erase a person.';
  end if;

  select exists(select 1 from payments where person_id = target_person_id) into has_payments;

  update payments set marked_by_person_id = null where marked_by_person_id = target_person_id;

  if not has_payments then
    delete from people where id = target_person_id;
    return 'deleted';
  end if;

  update club2coach_coach_listings set deleted_at = coalesce(deleted_at, now()) where person_id = target_person_id;
  update club2coach_club_vacancies set deleted_at = coalesce(deleted_at, now()) where person_id = target_person_id;
  update coach2mentor_coach_listings set deleted_at = coalesce(deleted_at, now()) where person_id = target_person_id;
  update coach2mentor_mentor_listings
     set deleted_at = coalesce(deleted_at, now()),
         bio = null, notes = null, intro_video_url = null, fa_number = null,
         accreditation_evidence_path = null, accreditation_evidence_filename = null,
         accreditation_evidence_uploaded_at = null
   where person_id = target_person_id;

  update support_queries
     set name = 'Deleted user', email = 'deleted@deleted.invalid', message = '[removed at the user''s request]'
   where person_id = target_person_id;

  update people
     set full_name = 'Deleted user',
         mobile = lpad(abs(hashtext(id::text)::bigint)::text, 10, '0'),
         email = 'deleted-' || id::text || '@deleted.invalid',
         gender = null, region = null, current_licence = null, postcode = null
   where id = target_person_id;

  return 'anonymised';
end;
$$;
revoke all on function admin_erase_person(uuid) from public, anon;
grant execute on function admin_erase_person(uuid) to authenticated;

commit;
