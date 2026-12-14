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
