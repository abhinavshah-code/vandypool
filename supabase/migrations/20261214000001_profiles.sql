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
