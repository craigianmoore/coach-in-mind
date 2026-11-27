-- Round 2 (refreshed email) marker: one send per person/contact.
alter table invite_recipients add column if not exists round2_sent_at timestamptz;
alter table club_contacts add column if not exists round2_sent_at timestamptz;
alter table club_extra_contacts add column if not exists round2_sent_at timestamptz;
