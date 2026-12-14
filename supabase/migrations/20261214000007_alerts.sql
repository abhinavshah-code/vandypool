-- Step 7: email and text alerts. Sending happens in the app (src/lib/notify.ts);
-- these columns make sure nobody gets the same alert twice.

alter table public.group_members
  add column reminded_at timestamptz,
  add column payment_reminded_at timestamptz;

alter table public.trips add column match_alerted_at timestamptz;
