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
