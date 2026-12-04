-- Run this once if you already ran the earlier schema.sql version.
-- It permits visitors to read availability while keeping trainer_settings private.

create or replace function public.is_active_trainer(p_trainer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trainer_settings ts
    where ts.user_id = p_trainer_id and ts.is_active = true
  );
$$;

revoke all on function public.is_active_trainer(uuid) from public;
grant execute on function public.is_active_trainer(uuid) to anon, authenticated;

drop policy if exists "Public reads slot availability" on public.availability_slots;
create policy "Public reads slot availability"
  on public.availability_slots for select to anon, authenticated
  using (public.is_active_trainer(trainer_id));
