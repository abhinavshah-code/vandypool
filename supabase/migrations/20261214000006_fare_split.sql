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
