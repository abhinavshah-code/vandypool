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
