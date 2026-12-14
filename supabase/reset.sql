-- Undoes supabase/setup-all.sql so it can be run again from scratch.
-- WARNING: deletes all VandyPool data (profiles, trips, groups, chat).
-- Uploaded photos and receipts stay in Storage; delete them there if needed.

drop trigger if exists enforce_vanderbilt_email on auth.users;

drop table if exists
  public.reports, public.messages, public.blocks, public.group_members,
  public.ride_groups, public.trips, public.private_profiles, public.profiles
  cascade;

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'can_join', 'cancel_trip', 'count_matches_with_filters', 'enforce_vanderbilt_email',
      'filters_accept', 'find_matches', 'flag_receipt', 'group_details', 'group_is_confirmed',
      'hand_off_booker', 'is_group_member', 'join_group', 'leave_group', 'mark_here',
      'mark_paid', 'my_share_token', 'refresh_group', 'ride_fits', 'set_quotes',
      'set_receipt', 'shared_trip', 'trip_solo_group', 'trips_guard_update')
  loop
    execute 'drop function if exists ' || f.sig || ' cascade';
  end loop;
end;
$$;

drop type if exists
  public.trip_direction, public.ride_pref, public.gender_filter, public.trip_status,
  public.class_year, public.gender
  cascade;

drop policy if exists "You can upload your own photo" on storage.objects;
drop policy if exists "You can replace your own photo" on storage.objects;
drop policy if exists "You can delete your own photo" on storage.objects;
drop policy if exists "Group members can see their receipts" on storage.objects;
drop policy if exists "The booker can upload the receipt" on storage.objects;
