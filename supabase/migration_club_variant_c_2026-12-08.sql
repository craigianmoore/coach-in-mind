-- Club invitation version C ("Unsure of the quality of coach you are about to interview?"): allow it in the variant column.
alter table club_contacts drop constraint if exists club_contacts_invite_variant_check;
alter table club_contacts add constraint club_contacts_invite_variant_check check (invite_variant in ('A','B','C'));
alter table club_extra_contacts drop constraint if exists club_extra_contacts_invite_variant_check;
alter table club_extra_contacts add constraint club_extra_contacts_invite_variant_check check (invite_variant in ('A','B','C'));
