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
