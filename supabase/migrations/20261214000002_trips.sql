-- Step 2: posting trips.

create type public.trip_direction as enum ('to_bna', 'from_bna');
create type public.ride_pref as enum ('cheapest', 'premium');
create type public.gender_filter as enum ('any', 'women', 'men');
create type public.trip_status as enum ('open', 'cancelled');

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  direction public.trip_direction not null,
  -- The window when you can leave campus (to BNA) or will be ready at the
  -- airport pickup area (from BNA).
  window_start timestamptz not null,
  window_end timestamptz not null,
  -- Campus meet-up spot (to BNA) or campus drop-off spot (from BNA).
  -- Ids match MEET_SPOTS in src/lib/spots.ts.
  spot_id text not null check (spot_id ~ '^[a-z0-9-]{1,40}$'),
  party_size smallint not null default 1 check (party_size between 1 and 6),
  bags smallint not null default 0 check (bags between 0 and 12),
  ride_pref public.ride_pref not null default 'cheapest',
  filter_gender public.gender_filter not null default 'any',
  -- Empty means any class year.
  filter_years public.class_year[] not null default '{}',
  status public.trip_status not null default 'open',
  created_at timestamptz not null default now(),
  constraint window_order check (window_end > window_start),
  constraint window_length check (window_end - window_start <= interval '8 hours')
);

create index trips_matching_idx on public.trips (direction, window_start) where status = 'open';
create index trips_user_idx on public.trips (user_id, window_start);

alter table public.trips enable row level security;

-- Other students never read your trip row directly; matching goes through
-- a function that only returns what a match needs to show.
create policy "You can see your own trips"
  on public.trips for select to authenticated using (user_id = (select auth.uid()));
create policy "You can post trips"
  on public.trips for insert to authenticated
  with check (user_id = (select auth.uid()) and window_start > now() - interval '1 hour');
create policy "You can edit your own trips"
  on public.trips for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "You can delete your own trips"
  on public.trips for delete to authenticated using (user_id = (select auth.uid()));
