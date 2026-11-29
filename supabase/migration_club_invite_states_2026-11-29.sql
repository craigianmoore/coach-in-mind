-- Which states club invitations go to (Victoria and/or Tasmania). Default Victoria only, as before.
alter table platform_settings add column if not exists club_invite_states text[] not null default '{VIC}';
