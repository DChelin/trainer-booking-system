-- Trainer Booking System
-- Run this complete script in Supabase SQL Editor.
-- All timestamps are interpreted in Africa/Johannesburg by the application.
-- Public users can see slot availability, but never booking contact details.

create extension if not exists pgcrypto;

create table if not exists public.trainer_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null default 'Personal Trainer',
  timezone text not null default 'Africa/Johannesburg',
  booking_notice_hours integer not null default 2 check (booking_notice_hours >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.availability_slots (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references auth.users(id) on delete cascade,
  slot_date date not null,
  start_time time without time zone not null,
  end_time time without time zone not null,
  status text not null default 'available'
    check (status in ('available', 'booked', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint availability_slots_valid_time check (end_time > start_time),
  constraint availability_slots_unique_start unique (trainer_id, slot_date, start_time)
);

create index if not exists availability_slots_public_lookup
  on public.availability_slots (slot_date, start_time, status);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null unique references public.availability_slots(id) on delete restrict,
  trainer_id uuid not null references auth.users(id) on delete cascade,
  client_name text not null,
  client_email text not null,
  client_phone text not null,
  training_goal text not null,
  client_notes text,
  status text not null default 'confirmed'
    check (status in ('confirmed', 'cancelled')),
  google_event_id text,
  google_calendar_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_name_length check (char_length(client_name) between 2 and 120),
  constraint booking_email_length check (char_length(client_email) between 5 and 254),
  constraint booking_phone_length check (char_length(client_phone) between 5 and 40),
  constraint booking_goal_length check (char_length(training_goal) between 2 and 120),
  constraint booking_notes_length check (client_notes is null or char_length(client_notes) <= 2000)
);

create index if not exists bookings_trainer_created
  on public.bookings (trainer_id, created_at desc);

alter table public.trainer_settings enable row level security;
alter table public.availability_slots enable row level security;
alter table public.bookings enable row level security;

-- Trainer can manage their own settings.
drop policy if exists "Trainer reads own settings" on public.trainer_settings;
create policy "Trainer reads own settings"
  on public.trainer_settings for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Trainer updates own settings" on public.trainer_settings;
create policy "Trainer updates own settings"
  on public.trainer_settings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Trainer creates own settings" on public.trainer_settings;
create policy "Trainer creates own settings"
  on public.trainer_settings for insert to authenticated
  with check (user_id = (select auth.uid()));

-- SECURITY DEFINER helper allows the public availability policy to check whether
-- the trainer is active without granting public access to trainer_settings.
create or replace function public.is_active_trainer(p_trainer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $
  select exists (
    select 1 from public.trainer_settings ts
    where ts.user_id = p_trainer_id and ts.is_active = true
  );
$;

revoke all on function public.is_active_trainer(uuid) from public;
grant execute on function public.is_active_trainer(uuid) to anon, authenticated;

-- Slot rows contain availability only; no client details are stored here.
-- Public visitors may read active trainer slots, including booked/blocked status.
drop policy if exists "Public reads slot availability" on public.availability_slots;
create policy "Public reads slot availability"
  on public.availability_slots for select to anon, authenticated
  using (public.is_active_trainer(trainer_id));

drop policy if exists "Trainer manages own slots" on public.availability_slots;
create policy "Trainer manages own slots"
  on public.availability_slots for all to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

-- Booking rows are private to the trainer. No public SELECT/INSERT policy exists.
drop policy if exists "Trainer reads own bookings" on public.bookings;
create policy "Trainer reads own bookings"
  on public.bookings for select to authenticated
  using (trainer_id = (select auth.uid()));

drop policy if exists "Trainer updates own bookings" on public.bookings;
create policy "Trainer updates own bookings"
  on public.bookings for update to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

-- Atomic public booking operation: locks the slot to prevent double bookings.
create or replace function public.create_public_booking(
  p_slot_id uuid,
  p_client_name text,
  p_client_email text,
  p_client_phone text,
  p_training_goal text,
  p_client_notes text default null
)
returns table (booking_id uuid, booked_slot_date date, booked_start_time time without time zone)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slot public.availability_slots%rowtype;
  v_booking_id uuid;
begin
  if p_client_name is null or char_length(trim(p_client_name)) not between 2 and 120 then
    raise exception 'Please enter a valid name.';
  end if;
  if p_client_email is null or char_length(trim(p_client_email)) not between 5 and 254
     or trim(p_client_email) !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}$' then
    raise exception 'Please enter a valid email address.';
  end if;
  if p_client_phone is null or char_length(trim(p_client_phone)) not between 5 and 40 then
    raise exception 'Please enter a valid phone number.';
  end if;
  if p_training_goal is null or char_length(trim(p_training_goal)) not between 2 and 120 then
    raise exception 'Please select a training goal.';
  end if;
  if p_client_notes is not null and char_length(p_client_notes) > 2000 then
    raise exception 'Notes are too long.';
  end if;

  select s.* into v_slot
  from public.availability_slots s
  join public.trainer_settings ts on ts.user_id = s.trainer_id and ts.is_active = true
  where s.id = p_slot_id
  for update of s;

  if not found or v_slot.status <> 'available' then
    raise exception 'This time is no longer available. Please choose another slot.';
  end if;

  if (v_slot.slot_date + v_slot.start_time) <= (now() at time zone 'Africa/Johannesburg') then
    raise exception 'This appointment time has already passed.';
  end if;

  insert into public.bookings (
    slot_id, trainer_id, client_name, client_email, client_phone, training_goal, client_notes
  ) values (
    v_slot.id, v_slot.trainer_id, trim(p_client_name), lower(trim(p_client_email)),
    trim(p_client_phone), trim(p_training_goal), nullif(trim(coalesce(p_client_notes, '')), '')
  ) returning id into v_booking_id;

  update public.availability_slots
  set status = 'booked', updated_at = now()
  where id = v_slot.id;

  return query select v_booking_id, v_slot.slot_date, v_slot.start_time;
end;
$$;

revoke all on function public.create_public_booking(uuid,text,text,text,text,text) from public;
grant execute on function public.create_public_booking(uuid,text,text,text,text,text) to anon, authenticated;

-- No public access to private booking data.
revoke all on public.bookings from anon;
grant select, update on public.bookings to authenticated;
grant select on public.availability_slots to anon, authenticated;
grant insert, update, delete on public.availability_slots to authenticated;
grant select, insert, update on public.trainer_settings to authenticated;

-- Do not grant direct anonymous writes to any table.
