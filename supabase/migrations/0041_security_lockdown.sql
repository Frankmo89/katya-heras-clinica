-- 0041_security_lockdown.sql
--
-- Security lockdown after the November 2026 audit.
--
-- Policy names below match the LIVE database (pg_policies, 2026-11-30).
-- Several differ from older migrations, so each old name is dropped with
-- IF EXISTS. The whole file runs in one transaction: if any line fails,
-- nothing changes. Safe to re-run.
--
-- What it does:
--   1. Adds a staff allowlist (public.staff_users) and is_clinic_admin().
--      Being signed in is no longer enough: the account must be on the list.
--   2. Seeds the list with every account that exists today. Sign-ups are off
--      and the only accounts are clinic staff. Do NOT re-run this seed once
--      non-staff accounts exist.
--   3. Replaces every "any signed-in user" policy with is_clinic_admin().
--      This also adds the missing staff SELECT on products (/admin/tienda).
--   4. Drops two legacy anon policies that bypass confirm_booking().
--   5. Hides blocked_slots and schedule_exceptions (they hold a free-text
--      "reason") from the public. Only the admin panel and security-definer
--      functions read them.
--   6. Stops anonymous bookings from overwriting patient records by phone.
--   7. Adds length and email-format limits to NEW bookings (existing rows
--      are not checked).
--
-- Not covered here (follow-up code PR):
--   - requireStaffSession() and proxy.ts must also call is_clinic_admin().
--   - admin_create_booking() and generate_available_slots() are security
--     definer and granted to authenticated; add an is_clinic_admin() guard.
--   - Storage bucket policies (storage.objects) still allow any signed-in
--     user to upload.

begin;

-- ── 1. Staff allowlist ──────────────────────────────────────────────────────

create table if not exists public.staff_users (
  user_id    uuid        primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.staff_users enable row level security;
-- No policies on purpose: only is_clinic_admin() (security definer) reads
-- this table. Add or remove staff from the SQL Editor.

create or replace function public.is_clinic_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff_users where user_id = auth.uid()
  );
$$;

revoke all on function public.is_clinic_admin() from public;
grant execute on function public.is_clinic_admin() to anon, authenticated;

-- ── 2. Seed: every account that exists right now is staff ──────────────────

insert into public.staff_users (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- ── 3. Staff-only access ────────────────────────────────────────────────────

-- patients
drop policy if exists "authenticated_all_patients"        on public.patients;
drop policy if exists "Authenticated can manage patients" on public.patients;
drop policy if exists "staff_all_patients"                on public.patients;
create policy "staff_all_patients" on public.patients
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- patient_histories
drop policy if exists "Authenticated can manage histories" on public.patient_histories;
drop policy if exists "staff_all_patient_histories"        on public.patient_histories;
create policy "staff_all_patient_histories" on public.patient_histories
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- physical_evaluations
drop policy if exists "Authenticated can manage evaluations" on public.physical_evaluations;
drop policy if exists "staff_all_physical_evaluations"       on public.physical_evaluations;
create policy "staff_all_physical_evaluations" on public.physical_evaluations
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- bookings
drop policy if exists "Authenticated users can manage bookings" on public.bookings;
drop policy if exists "staff_all_bookings"                      on public.bookings;
create policy "staff_all_bookings" on public.bookings
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- available_slots (public read of open slots stays)
drop policy if exists "Authenticated full access" on public.available_slots;
drop policy if exists "staff_all_available_slots" on public.available_slots;
create policy "staff_all_available_slots" on public.available_slots
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- blocked_slots (public read removed, see section 5)
drop policy if exists "Authenticated full access" on public.blocked_slots;
drop policy if exists "staff_all_blocked_slots"   on public.blocked_slots;
create policy "staff_all_blocked_slots" on public.blocked_slots
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- booking_settings (public read stays: the booking page needs it)
drop policy if exists "Authenticated full access"  on public.booking_settings;
drop policy if exists "staff_all_booking_settings" on public.booking_settings;
create policy "staff_all_booking_settings" on public.booking_settings
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- clinic_schedule (public read stays)
drop policy if exists "Authenticated can manage clinic schedule" on public.clinic_schedule;
drop policy if exists "staff_all_clinic_schedule"                on public.clinic_schedule;
create policy "staff_all_clinic_schedule" on public.clinic_schedule
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- clinic_settings (public read stays)
drop policy if exists "Authenticated can manage clinic settings" on public.clinic_settings;
drop policy if exists "staff_all_clinic_settings"                on public.clinic_settings;
create policy "staff_all_clinic_settings" on public.clinic_settings
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- schedule_exceptions (public read removed, see section 5)
drop policy if exists "Authenticated can manage schedule exceptions" on public.schedule_exceptions;
drop policy if exists "staff_all_schedule_exceptions"                on public.schedule_exceptions;
create policy "staff_all_schedule_exceptions" on public.schedule_exceptions
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- shop_settings (public read stays)
drop policy if exists "Authenticated can manage shop settings" on public.shop_settings;
drop policy if exists "staff_all_shop_settings"                on public.shop_settings;
create policy "staff_all_shop_settings" on public.shop_settings
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- services (public read stays)
drop policy if exists "Authenticated can insert services" on public.services;
drop policy if exists "Authenticated can update services" on public.services;
drop policy if exists "Authenticated can delete services" on public.services;
drop policy if exists "staff_all_services"                on public.services;
create policy "staff_all_services" on public.services
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- products (public read stays; FOR ALL adds the staff SELECT that was missing)
drop policy if exists "products_auth_insert" on public.products;
drop policy if exists "products_auth_update" on public.products;
drop policy if exists "products_auth_delete" on public.products;
drop policy if exists "staff_all_products"   on public.products;
create policy "staff_all_products" on public.products
  for all to authenticated
  using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- AI tables: staff read only (all writes go through the service role)
drop policy if exists "auth_read_ai_clinical_audit" on public.ai_clinical_audit;
drop policy if exists "staff_read_ai_clinical_audit" on public.ai_clinical_audit;
create policy "staff_read_ai_clinical_audit" on public.ai_clinical_audit
  for select to authenticated using (public.is_clinic_admin());

drop policy if exists "auth_read_ai_clinical_events" on public.ai_clinical_events;
drop policy if exists "staff_read_ai_clinical_events" on public.ai_clinical_events;
create policy "staff_read_ai_clinical_events" on public.ai_clinical_events
  for select to authenticated using (public.is_clinic_admin());

drop policy if exists "authenticated_read_own_or_all_admin" on public.ai_learning_events;
drop policy if exists "staff_read_ai_learning_events"       on public.ai_learning_events;
create policy "staff_read_ai_learning_events" on public.ai_learning_events
  for select to authenticated using (public.is_clinic_admin());

drop policy if exists "auth_read_ai_marketing_events" on public.ai_marketing_events;
drop policy if exists "staff_read_ai_marketing_events" on public.ai_marketing_events;
create policy "staff_read_ai_marketing_events" on public.ai_marketing_events
  for select to authenticated using (public.is_clinic_admin());

-- ── 4. Legacy anon policies ─────────────────────────────────────────────────
-- Public booking goes through confirm_booking() (security definer), which
-- checks the slot, blocks and overlaps. These two let anyone skip it:
--   - insert any booking (any status, any notes, starts_at null)
--   - mark every open slot as booked in one request
drop policy if exists "Public can insert bookings" on public.bookings;
drop policy if exists "Anon can mark slot booked"  on public.available_slots;

-- ── 5. Hide free-text reasons from the public ──────────────────────────────
drop policy if exists "Public read-only"                  on public.blocked_slots;
drop policy if exists "Anon can read schedule exceptions" on public.schedule_exceptions;

-- ── 6. Bookings never overwrite an existing patient ────────────────────────
-- Before: a booking with a known phone replaced that patient's name and
-- email. Anyone could rename a patient, and family members who share a
-- phone overwrote each other. Now the first record wins; staff edit it.
create or replace function public.sync_patient_from_booking()
  returns trigger
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  if new.patient_phone is not null and trim(new.patient_phone) <> '' then
    insert into public.patients (full_name, email, phone)
    values (new.patient_name, new.patient_email, trim(new.patient_phone))
    on conflict (phone) do nothing;
  end if;
  return new;
end;
$$;

-- ── 7. Limits on new bookings ───────────────────────────────────────────────
-- NOT VALID: checks new and updated rows only; existing rows are left alone.
alter table public.bookings drop constraint if exists bookings_patient_name_len;
alter table public.bookings drop constraint if exists bookings_patient_email_len;
alter table public.bookings drop constraint if exists bookings_patient_email_format;
alter table public.bookings drop constraint if exists bookings_patient_phone_len;
alter table public.bookings drop constraint if exists bookings_notes_len;

alter table public.bookings
  add constraint bookings_patient_name_len
    check (char_length(patient_name) <= 120) not valid,
  add constraint bookings_patient_email_len
    check (char_length(patient_email) <= 254) not valid,
  add constraint bookings_patient_email_format
    check (patient_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') not valid,
  add constraint bookings_patient_phone_len
    check (char_length(patient_phone) <= 30) not valid,
  add constraint bookings_notes_len
    check (char_length(notes) <= 1000) not valid;

notify pgrst, 'reload schema';

commit;
