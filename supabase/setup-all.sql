-- All VandyPool database setup in one file (the migrations in order).
-- Paste this whole file into Supabase > SQL Editor and click Run, once.
-- If it fails partway, run supabase/reset.sql first, then this again.

-- ===== supabase/migrations/20261214000001_profiles.sql =====
-- Step 1: sign-in and profiles.

-- Only @vanderbilt.edu addresses can create an account (or change their email).
create or replace function public.enforce_vanderbilt_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or lower(new.email) !~ '^[^@\s]+@vanderbilt\.edu$' then
    raise exception 'Only @vanderbilt.edu email addresses can join VandyPool';
  end if;
  return new;
end;
$$;

create trigger enforce_vanderbilt_email
  before insert or update of email on auth.users
  for each row execute function public.enforce_vanderbilt_email();

create type public.class_year as enum ('freshman', 'sophomore', 'junior', 'senior', 'grad');
create type public.gender as enum ('woman', 'man', 'nonbinary', 'undisclosed');

-- What other students can see about you.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null check (char_length(trim(first_name)) between 1 and 40),
  last_initial text not null check (last_initial ~ '^[A-Z]$'),
  class_year public.class_year,
  photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- What only you can see. Phone and Venmo are shared with your confirmed
-- ride group through a separate function (added in a later step).
-- Gender is never shown to anyone; it is only used for matching filters.
create table public.private_profiles (
  id uuid primary key references public.profiles (id) on delete cascade,
  phone text not null check (phone ~ '^\+1[0-9]{10}$'),
  venmo text check (venmo is null or venmo ~ '^[A-Za-z0-9_-]{5,30}$'),
  gender public.gender,
  agreed_policy_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.private_profiles enable row level security;

create policy "Signed-in students can see profiles"
  on public.profiles for select to authenticated using (true);
create policy "You can create your own profile"
  on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "You can edit your own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "You can see your private details"
  on public.private_profiles for select to authenticated using (id = (select auth.uid()));
create policy "You can add your private details"
  on public.private_profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "You can edit your private details"
  on public.private_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Profile photos: anyone signed in can view; you can only upload into your own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "You can upload your own photo"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "You can replace your own photo"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "You can delete your own photo"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ===== supabase/migrations/20261214000002_trips.sql =====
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

-- ===== supabase/migrations/20261214000003_matching.sql =====
-- Step 3: ride groups and matching.
--
-- How it works: every trip you post starts in its own ride group (just you).
-- Matching suggests other groups you could join. Joining moves your trip into
-- that group and narrows the group's time window to the overlap. Leaving
-- moves your trip back into a group of its own, so it keeps getting matches.

create table public.ride_groups (
  id uuid primary key default gen_random_uuid(),
  direction public.trip_direction not null,
  -- The overlap of every member's window. The group leaves at window_start:
  -- the earliest time everyone can make.
  window_start timestamptz not null,
  window_end timestamptz not null,
  spot_id text not null,
  booker_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.ride_groups (id) on delete cascade,
  trip_id uuid not null unique references public.trips (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  here_at timestamptz,
  primary key (group_id, trip_id)
);
create index group_members_user_idx on public.group_members (user_id);
create index ride_groups_matching_idx on public.ride_groups (direction, window_start);

create table public.blocks (
  blocker uuid not null references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

alter table public.ride_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.blocks enable row level security;

-- ---------------------------------------------------------------------------
-- Helpers (not callable from the app)
-- ---------------------------------------------------------------------------

create or replace function public.is_group_member(p_group uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group and user_id = (select auth.uid())
  );
$$;

-- Must match RIDE_TYPES in src/lib/rides.ts.
create or replace function public.ride_fits(p_people int, p_bags int)
returns boolean
language sql immutable set search_path = ''
as $$
  select (p_people <= 4 and p_bags <= 4) or (p_people <= 6 and p_bags <= 6);
$$;

-- Does a trip's filter (gender, class years) accept the other student?
create or replace function public.filters_accept(
  p_gender public.gender_filter, p_years public.class_year[], p_other uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select
    (p_gender = 'any' or exists (
      select 1 from public.private_profiles pp
      where pp.id = p_other
        and pp.gender = case p_gender when 'women' then 'woman'::public.gender
                                      else 'man'::public.gender end))
    and
    (cardinality(p_years) = 0 or exists (
      select 1 from public.profiles p
      where p.id = p_other and p.class_year = any (p_years)));
$$;

-- Can this trip join this group? Checks direction, lock time, overlap,
-- seats, bags, both-way filters and blocks against every member.
create or replace function public.can_join(p_trip public.trips, p_group uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  with g as (
    select * from public.ride_groups where id = p_group
  ), m as (
    select t.* from public.group_members gm
    join public.trips t on t.id = gm.trip_id
    where gm.group_id = p_group
  )
  select
    exists (select 1 from m)
    and (select direction from g) = p_trip.direction
    and (select window_start from g) - interval '2 hours' > now()
    and least((select window_end from g), p_trip.window_end)
        - greatest((select window_start from g), p_trip.window_start) >= interval '15 minutes'
    and not exists (select 1 from m where m.user_id = p_trip.user_id)
    and public.ride_fits(
          (select sum(party_size) from m)::int + p_trip.party_size,
          (select sum(bags) from m)::int + p_trip.bags)
    and not exists (
      select 1 from m
      where not public.filters_accept(p_trip.filter_gender, p_trip.filter_years, m.user_id)
         or not public.filters_accept(m.filter_gender, m.filter_years, p_trip.user_id)
         or exists (
           select 1 from public.blocks b
           where (b.blocker = m.user_id and b.blocked = p_trip.user_id)
              or (b.blocker = p_trip.user_id and b.blocked = m.user_id)));
$$;

revoke execute on function public.filters_accept(public.gender_filter, public.class_year[], uuid) from public, anon, authenticated;
revoke execute on function public.can_join(public.trips, uuid) from public, anon, authenticated;

-- Every new trip starts in a group of its own.
create or replace function public.trip_solo_group()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_group uuid;
begin
  insert into public.ride_groups (direction, window_start, window_end, spot_id, booker_id)
  values (new.direction, new.window_start, new.window_end, new.spot_id, new.user_id)
  returning id into v_group;
  insert into public.group_members (group_id, trip_id, user_id)
  values (v_group, new.id, new.user_id);
  return new;
end;
$$;

create trigger trip_solo_group
  after insert on public.trips
  for each row execute function public.trip_solo_group();

-- Recompute a group's window and booker after someone leaves.
create or replace function public.refresh_group(p_group uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.group_members where group_id = p_group) then
    delete from public.ride_groups where id = p_group;
    return;
  end if;
  update public.ride_groups g set
    window_start = w.s,
    window_end = w.e,
    booker_id = case
      when g.booker_id in (select user_id from public.group_members where group_id = p_group)
        then g.booker_id
      else (select user_id from public.group_members where group_id = p_group
            order by joined_at limit 1)
    end
  from (
    select max(t.window_start) s, min(t.window_end) e
    from public.group_members gm join public.trips t on t.id = gm.trip_id
    where gm.group_id = p_group
  ) w
  where g.id = p_group;
end;
$$;
revoke execute on function public.refresh_group(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- What the app calls
-- ---------------------------------------------------------------------------

-- Groups your trip could join. Empty if your trip already has company.
create or replace function public.find_matches(p_trip uuid)
returns table (
  group_id uuid,
  window_start timestamptz,
  window_end timestamptz,
  overlap_minutes int,
  spot_id text,
  people int,
  bags int,
  members jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  t public.trips;
  v_my_group uuid;
begin
  select * into t from public.trips
  where id = p_trip and user_id = (select auth.uid()) and status = 'open';
  if not found then
    return;
  end if;
  select gm.group_id into v_my_group from public.group_members gm where gm.trip_id = t.id;
  if (select count(*) from public.group_members gm where gm.group_id = v_my_group) > 1 then
    return;
  end if;

  return query
  select
    g.id,
    greatest(g.window_start, t.window_start),
    least(g.window_end, t.window_end),
    (extract(epoch from least(g.window_end, t.window_end)
                      - greatest(g.window_start, t.window_start)) / 60)::int,
    g.spot_id,
    s.people,
    s.bags,
    s.members
  from public.ride_groups g
  cross join lateral (
    select
      sum(mt.party_size)::int as people,
      sum(mt.bags)::int as bags,
      jsonb_agg(jsonb_build_object(
        'first_name', p.first_name,
        'last_initial', p.last_initial,
        'photo_path', p.photo_path,
        'party_size', mt.party_size) order by gm.joined_at) as members
    from public.group_members gm
    join public.trips mt on mt.id = gm.trip_id
    join public.profiles p on p.id = gm.user_id
    where gm.group_id = g.id
  ) s
  where g.direction = t.direction
    and g.id <> v_my_group
    and g.window_start < t.window_end
    and g.window_end > t.window_start
    and public.can_join(t, g.id);
end;
$$;

-- How many of the possible groups are left with the given filters, so the
-- filter screen can show "1 of 3 matches".
create or replace function public.count_matches_with_filters(
  p_trip uuid, p_gender public.gender_filter, p_years public.class_year[])
returns table (total int, kept int)
language plpgsql stable security definer set search_path = ''
as $$
declare
  t public.trips;
  t2 public.trips;
begin
  select * into t from public.trips
  where id = p_trip and user_id = (select auth.uid()) and status = 'open';
  if not found then
    return query select 0, 0;
    return;
  end if;
  t.filter_gender := 'any';
  t.filter_years := '{}';
  t2 := t;
  t2.filter_gender := p_gender;
  t2.filter_years := coalesce(p_years, '{}');
  return query
  select
    count(*) filter (where public.can_join(t, g.id))::int,
    count(*) filter (where public.can_join(t, g.id) and public.can_join(t2, g.id))::int
  from public.ride_groups g
  where g.direction = t.direction
    and g.id <> (select gm.group_id from public.group_members gm where gm.trip_id = t.id)
    and g.window_start < t.window_end
    and g.window_end > t.window_start;
end;
$$;

-- Move your trip into another group.
create or replace function public.join_group(p_trip uuid, p_group uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  t public.trips;
  v_old uuid;
begin
  select * into t from public.trips
  where id = p_trip and user_id = (select auth.uid()) and status = 'open'
  for update;
  if not found then
    raise exception 'Trip not found';
  end if;
  -- Lock the target group so two people can't overfill it at once.
  perform 1 from public.ride_groups where id = p_group for update;
  select group_id into v_old from public.group_members where trip_id = t.id;
  if v_old = p_group then
    return p_group;
  end if;
  if (select count(*) from public.group_members where group_id = v_old) > 1 then
    raise exception 'Leave your current group before joining another';
  end if;
  if not public.can_join(t, p_group) then
    raise exception 'This ride is no longer available';
  end if;

  delete from public.ride_groups where id = v_old;
  insert into public.group_members (group_id, trip_id, user_id)
  values (p_group, t.id, t.user_id);
  update public.ride_groups set
    window_start = greatest(window_start, t.window_start),
    window_end = least(window_end, t.window_end)
  where id = p_group;
  return p_group;
end;
$$;

-- Leave your group. Your trip goes back into a group of its own.
create or replace function public.leave_group(p_trip uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  t public.trips;
  v_old uuid;
  v_new uuid;
begin
  select * into t from public.trips
  where id = p_trip and user_id = (select auth.uid())
  for update;
  if not found then
    raise exception 'Trip not found';
  end if;
  select group_id into v_old from public.group_members where trip_id = t.id;
  if (select count(*) from public.group_members where group_id = v_old) <= 1 then
    return v_old;
  end if;
  perform 1 from public.ride_groups where id = v_old for update;
  delete from public.group_members where trip_id = t.id;
  perform public.refresh_group(v_old);

  insert into public.ride_groups (direction, window_start, window_end, spot_id, booker_id)
  values (t.direction, t.window_start, t.window_end, t.spot_id, t.user_id)
  returning id into v_new;
  insert into public.group_members (group_id, trip_id, user_id) values (v_new, t.id, t.user_id);
  return v_new;
end;
$$;

-- Cancel a trip: leaves its group and takes it out of matching.
create or replace function public.cancel_trip(p_trip uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_group uuid;
begin
  perform public.leave_group(p_trip);
  select group_id into v_group from public.group_members where trip_id = p_trip;
  delete from public.group_members where trip_id = p_trip;
  delete from public.ride_groups where id = v_group;
  update public.trips set status = 'cancelled'
  where id = p_trip and user_id = (select auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

create policy "Members can see their groups"
  on public.ride_groups for select to authenticated using (public.is_group_member(id));
create policy "Members can see who is in their groups"
  on public.group_members for select to authenticated using (public.is_group_member(group_id));

create policy "You can see who you blocked"
  on public.blocks for select to authenticated using (blocker = (select auth.uid()));
create policy "You can block someone"
  on public.blocks for insert to authenticated with check (blocker = (select auth.uid()));
create policy "You can unblock someone"
  on public.blocks for delete to authenticated using (blocker = (select auth.uid()));

-- Filters can be changed from the matches screen; cancelling goes through
-- cancel_trip so the trip also leaves its group.
create or replace function public.trips_guard_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and (
       new.direction is distinct from old.direction
    or new.window_start is distinct from old.window_start
    or new.window_end is distinct from old.window_end
    or new.party_size is distinct from old.party_size
    or new.bags is distinct from old.bags
    or new.status is distinct from old.status
    or new.user_id is distinct from old.user_id) then
    raise exception 'Only filters, spot and ride type can be changed. Cancel and repost to change the rest.';
  end if;
  return new;
end;
$$;
create trigger trips_guard_update
  before update on public.trips
  for each row execute function public.trips_guard_update();

-- ===== supabase/migrations/20261214000004_group_page.sql =====
-- Step 4: the ride group page (members, chat, "I'm here", booker).

create table public.messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.ride_groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index messages_group_idx on public.messages (group_id, created_at);

alter table public.messages enable row level security;

create policy "Members can read their group chat"
  on public.messages for select to authenticated using (public.is_group_member(group_id));
create policy "Members can post in their group chat"
  on public.messages for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_group_member(group_id));

-- Live chat updates in the browser.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;

-- A group is confirmed (locked) 2 hours before it leaves, if it has at least
-- 2 members. From then on, members can see each other's phone and Venmo.
create or replace function public.group_is_confirmed(p_group uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ride_groups g
    where g.id = p_group
      and now() >= g.window_start - interval '2 hours'
      and (select count(*) from public.group_members where group_id = g.id) >= 2
  );
$$;

-- Everything the group page needs about its members.
create or replace function public.group_details(p_group uuid)
returns table (
  user_id uuid,
  trip_id uuid,
  first_name text,
  last_initial text,
  photo_path text,
  party_size int,
  bags int,
  joined_at timestamptz,
  here_at timestamptz,
  is_booker boolean,
  phone text,
  venmo text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_confirmed boolean;
begin
  if not public.is_group_member(p_group) then
    return;
  end if;
  v_confirmed := public.group_is_confirmed(p_group);
  return query
  select
    gm.user_id, gm.trip_id, p.first_name, p.last_initial, p.photo_path,
    t.party_size::int, t.bags::int, gm.joined_at, gm.here_at,
    g.booker_id = gm.user_id,
    case when v_confirmed or gm.user_id = (select auth.uid()) then pp.phone end,
    case when v_confirmed or gm.user_id = (select auth.uid()) then pp.venmo end
  from public.group_members gm
  join public.ride_groups g on g.id = gm.group_id
  join public.trips t on t.id = gm.trip_id
  join public.profiles p on p.id = gm.user_id
  left join public.private_profiles pp on pp.id = gm.user_id
  where gm.group_id = p_group
  order by gm.joined_at;
end;
$$;

create or replace function public.mark_here(p_group uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.group_members set here_at = now()
  where group_id = p_group and user_id = (select auth.uid());
$$;

-- The booker can hand the job to someone else in the group.
create or replace function public.hand_off_booker(p_group uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.ride_groups set booker_id = p_user
  where id = p_group
    and booker_id = (select auth.uid())
    and exists (select 1 from public.group_members where group_id = p_group and user_id = p_user);
  if not found then
    raise exception 'Only the booker can hand off booking, to someone in the group';
  end if;
end;
$$;

-- ===== supabase/migrations/20261214000005_price_check.sql =====
-- Step 5: price check. The booker opens Uber and Lyft from the app and
-- types in the quotes; everyone sees which is cheaper per person.

alter table public.ride_groups
  add column ride_type text,
  add column uber_quote numeric(7, 2) check (uber_quote is null or uber_quote between 1 and 1000),
  add column lyft_quote numeric(7, 2) check (lyft_quote is null or lyft_quote between 1 and 1000),
  add column quoted_at timestamptz;

create or replace function public.set_quotes(
  p_group uuid, p_ride_type text, p_uber numeric, p_lyft numeric)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_ride_type !~ '^[a-z-]{1,20}$' then
    raise exception 'Unknown ride type';
  end if;
  update public.ride_groups set
    ride_type = p_ride_type,
    uber_quote = p_uber,
    lyft_quote = p_lyft,
    quoted_at = now()
  where id = p_group and booker_id = (select auth.uid());
  if not found then
    raise exception 'Only the booker can enter prices';
  end if;
end;
$$;

-- ===== supabase/migrations/20261214000006_fare_split.sql =====
-- Step 6: receipt upload and fare split. The booker uploads a screenshot of
-- the receipt and the total; each rider pays their share on Venmo.

alter table public.ride_groups
  add column receipt_path text,
  add column receipt_total numeric(7, 2) check (receipt_total is null or receipt_total between 1 and 2000),
  add column receipt_at timestamptz,
  add column receipt_flagged_by uuid references public.profiles (id) on delete set null;

alter table public.group_members add column paid_at timestamptz;

-- Receipts are private: only members of that group can see them.
-- Files are stored as <group id>/<file name>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "Group members can see their receipts"
  on storage.objects for select to authenticated
  using (bucket_id = 'receipts'
         and public.is_group_member(((storage.foldername(name))[1])::uuid));
create policy "The booker can upload the receipt"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts'
              and exists (select 1 from public.ride_groups g
                          where g.id = ((storage.foldername(name))[1])::uuid
                            and g.booker_id = (select auth.uid())));

create or replace function public.set_receipt(p_group uuid, p_path text, p_total numeric)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_path not like p_group::text || '/%' then
    raise exception 'Receipt is in the wrong folder';
  end if;
  update public.ride_groups set
    receipt_path = p_path,
    receipt_total = p_total,
    receipt_at = now(),
    receipt_flagged_by = null
  where id = p_group and booker_id = (select auth.uid());
  if not found then
    raise exception 'Only the booker can upload the receipt';
  end if;
end;
$$;

-- Anyone in the group can flag a receipt they disagree with (pauses payment
-- reminders), and clear their own flag once it's sorted out in chat.
create or replace function public.flag_receipt(p_group uuid, p_flag boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_group_member(p_group) then
    raise exception 'Not in this group';
  end if;
  update public.ride_groups set
    receipt_flagged_by = case when p_flag then (select auth.uid()) else null end
  where id = p_group
    and (p_flag or receipt_flagged_by = (select auth.uid()) or booker_id = (select auth.uid()));
end;
$$;

create or replace function public.mark_paid(p_group uuid, p_paid boolean)
returns void
language sql security definer set search_path = ''
as $$
  update public.group_members set paid_at = case when p_paid then now() end
  where group_id = p_group and user_id = (select auth.uid());
$$;

-- group_details gains each member's paid status.
drop function public.group_details(uuid);
create or replace function public.group_details(p_group uuid)
returns table (
  user_id uuid,
  trip_id uuid,
  first_name text,
  last_initial text,
  photo_path text,
  party_size int,
  bags int,
  joined_at timestamptz,
  here_at timestamptz,
  paid_at timestamptz,
  is_booker boolean,
  phone text,
  venmo text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_confirmed boolean;
begin
  if not public.is_group_member(p_group) then
    return;
  end if;
  v_confirmed := public.group_is_confirmed(p_group);
  return query
  select
    gm.user_id, gm.trip_id, p.first_name, p.last_initial, p.photo_path,
    t.party_size::int, t.bags::int, gm.joined_at, gm.here_at, gm.paid_at,
    g.booker_id = gm.user_id,
    case when v_confirmed or gm.user_id = (select auth.uid()) then pp.phone end,
    case when v_confirmed or gm.user_id = (select auth.uid()) then pp.venmo end
  from public.group_members gm
  join public.ride_groups g on g.id = gm.group_id
  join public.trips t on t.id = gm.trip_id
  join public.profiles p on p.id = gm.user_id
  left join public.private_profiles pp on pp.id = gm.user_id
  where gm.group_id = p_group
  order by gm.joined_at;
end;
$$;

-- ===== supabase/migrations/20261214000007_alerts.sql =====
-- Step 7: email and text alerts. Sending happens in the app (src/lib/notify.ts);
-- these columns make sure nobody gets the same alert twice.

alter table public.group_members
  add column reminded_at timestamptz,
  add column payment_reminded_at timestamptz;

alter table public.trips add column match_alerted_at timestamptz;

-- ===== supabase/migrations/20261214000008_safety.sql =====
-- Step 8: report/block and the share-trip link.

create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid not null references public.profiles (id) on delete cascade,
  reported uuid not null references public.profiles (id) on delete cascade,
  group_id uuid references public.ride_groups (id) on delete set null,
  reason text not null check (reason in ('no_show', 'unsafe', 'harassment', 'payment', 'fake_profile', 'other')),
  details text check (char_length(details) <= 2000),
  created_at timestamptz not null default now(),
  check (reporter <> reported)
);
alter table public.reports enable row level security;

-- Reports are reviewed in the Supabase dashboard. Students can file them and
-- see their own, nothing else.
create policy "You can file a report"
  on public.reports for insert to authenticated with check (reporter = (select auth.uid()));
create policy "You can see reports you filed"
  on public.reports for select to authenticated using (reporter = (select auth.uid()));

-- Share-trip link: a secret token per rider. Anyone with the link (a friend
-- or parent, not signed in) sees the basics of that ride.
alter table public.group_members
  add column share_token text not null unique default replace(gen_random_uuid()::text, '-', '');

create or replace function public.shared_trip(p_token text)
returns table (
  rider text,
  direction public.trip_direction,
  leave_at timestamptz,
  spot_id text,
  ride_type text,
  riders text[],
  here_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select
    p.first_name || ' ' || p.last_initial || '.',
    g.direction,
    g.window_start,
    g.spot_id,
    g.ride_type,
    array(select p2.first_name || ' ' || p2.last_initial || '.'
          from public.group_members m2 join public.profiles p2 on p2.id = m2.user_id
          where m2.group_id = g.id order by m2.joined_at),
    gm.here_at
  from public.group_members gm
  join public.ride_groups g on g.id = gm.group_id
  join public.profiles p on p.id = gm.user_id
  where gm.share_token = p_token
    and length(p_token) = 32
    and g.window_start > now() - interval '1 day';
$$;
grant execute on function public.shared_trip(text) to anon;

-- Members can see their own share token.
create or replace function public.my_share_token(p_group uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select share_token from public.group_members
  where group_id = p_group and user_id = (select auth.uid());
$$;

-- ===== supabase/migrations/20261214000009_grants_and_payments.sql =====
-- 1. Let the app reach its tables. Newer Supabase projects don't grant this
--    automatically; row-level security still decides which rows each
--    student can see or change.
-- 2. Pay back with Venmo, Zelle or Cash App (not only Venmo).

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Payment method + handle replace the Venmo-only column.
create type public.pay_method as enum ('venmo', 'zelle', 'cashapp');
alter table public.private_profiles rename column venmo to pay_handle;
alter table public.private_profiles drop constraint if exists private_profiles_venmo_check;
alter table public.private_profiles
  add column pay_method public.pay_method not null default 'venmo',
  add constraint pay_handle_format check (
    pay_handle is null
    or (pay_method = 'venmo' and pay_handle ~ '^[A-Za-z0-9_-]{5,30}$')
    or (pay_method = 'cashapp' and pay_handle ~ '^[A-Za-z][A-Za-z0-9]{0,19}$')
    or (pay_method = 'zelle' and (pay_handle ~ '^\+1[0-9]{10}$' or pay_handle ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'))
  );

drop function public.group_details(uuid);
create or replace function public.group_details(p_group uuid)
returns table (
  user_id uuid,
  trip_id uuid,
  first_name text,
  last_initial text,
  photo_path text,
  party_size int,
  bags int,
  joined_at timestamptz,
  here_at timestamptz,
  paid_at timestamptz,
  is_booker boolean,
  phone text,
  pay_method public.pay_method,
  pay_handle text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_confirmed boolean;
begin
  if not public.is_group_member(p_group) then
    return;
  end if;
  v_confirmed := public.group_is_confirmed(p_group);
  return query
  select
    gm.user_id, gm.trip_id, p.first_name, p.last_initial, p.photo_path,
    t.party_size::int, t.bags::int, gm.joined_at, gm.here_at, gm.paid_at,
    g.booker_id = gm.user_id,
    case when v_confirmed or gm.user_id = (select auth.uid()) then pp.phone end,
    pp.pay_method,
    case when v_confirmed or gm.user_id = (select auth.uid()) then pp.pay_handle end
  from public.group_members gm
  join public.ride_groups g on g.id = gm.group_id
  join public.trips t on t.id = gm.trip_id
  join public.profiles p on p.id = gm.user_id
  left join public.private_profiles pp on pp.id = gm.user_id
  where gm.group_id = p_group
  order by gm.joined_at;
end;
$$;

-- Functions the app calls.
grant execute on function
  public.find_matches(uuid),
  public.count_matches_with_filters(uuid, public.gender_filter, public.class_year[]),
  public.join_group(uuid, uuid),
  public.leave_group(uuid),
  public.cancel_trip(uuid),
  public.group_details(uuid),
  public.mark_here(uuid),
  public.hand_off_booker(uuid, uuid),
  public.set_quotes(uuid, text, numeric, numeric),
  public.set_receipt(uuid, text, numeric),
  public.flag_receipt(uuid, boolean),
  public.mark_paid(uuid, boolean),
  public.my_share_token(uuid),
  public.is_group_member(uuid),
  public.group_is_confirmed(uuid),
  public.ride_fits(int, int)
to authenticated;
grant execute on function public.shared_trip(text) to anon, authenticated;

-- Internal helpers stay off-limits.
revoke execute on function public.filters_accept(public.gender_filter, public.class_year[], uuid) from public, anon, authenticated;
revoke execute on function public.can_join(public.trips, uuid) from public, anon, authenticated;
revoke execute on function public.refresh_group(uuid) from public, anon, authenticated;
