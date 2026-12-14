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
