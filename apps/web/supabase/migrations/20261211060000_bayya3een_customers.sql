/*
 * Bayya3een | بياعين — Customer accounts and delivery addresses (Phase 1, step 1)
 *
 * Decision: customers sign in with email and password, with the email
 * confirmed (Supabase Auth). The mobile number is collected now for delivery;
 * verifying it by OTP is Phase 2, so phone_verified_at is set by the server only.
 *
 * - customers: one row per auth user who shops, created by the app after
 *   sign-up. The customer reads and edits their own row; admins read all.
 * - addresses: up to 10 per customer, one default. Governorate comes from the
 *   governorates table; whether it is open is checked at checkout, not here.
 */

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 3 and 120),
  phone text not null check (phone ~ '^01[0125][0-9]{8}$'),
  phone_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.customers is 'Shoppers. id = auth.users.id. Phone is verified by OTP in phase 2.';

create index if not exists customers_phone_idx on public.customers (phone);

alter table public.customers enable row level security;

revoke all on public.customers from anon, authenticated;
grant select on public.customers to authenticated;
-- Column grants: the customer cannot set phone_verified_at or timestamps.
grant insert (id, full_name, phone) on public.customers to authenticated;
grant update (full_name, phone) on public.customers to authenticated;

drop policy if exists customers_own_read on public.customers;
create policy customers_own_read
  on public.customers for select
  to authenticated
  using (id = auth.uid() or public.is_platform_admin());

drop policy if exists customers_own_insert on public.customers;
create policy customers_own_insert
  on public.customers for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists customers_own_update on public.customers;
create policy customers_own_update
  on public.customers for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- A changed phone is no longer verified.
create or replace function public.customers_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.full_name := btrim(new.full_name);
  new.phone := regexp_replace(new.phone, '\s', '', 'g');
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    if new.phone is distinct from old.phone then
      new.phone_verified_at := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists customers_touch on public.customers;
create trigger customers_touch
  before insert or update on public.customers
  for each row execute function public.customers_touch();

drop trigger if exists audit_row on public.customers;
create trigger audit_row
  after insert or update or delete on public.customers
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Addresses
-- ---------------------------------------------------------------------------
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  label text not null default 'البيت' check (char_length(btrim(label)) between 1 and 40),
  recipient_name text not null check (char_length(btrim(recipient_name)) between 3 and 120),
  phone text not null check (phone ~ '^01[0125][0-9]{8}$'),
  governorate_id text not null references public.governorates (id),
  area text not null check (char_length(btrim(area)) between 2 and 120),
  street text not null check (char_length(btrim(street)) between 3 and 200),
  building text check (char_length(building) <= 40),
  floor text check (char_length(floor) <= 20),
  apartment text check (char_length(apartment) <= 20),
  landmark text check (char_length(landmark) <= 200),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists addresses_customer_idx on public.addresses (customer_id);
create unique index if not exists addresses_one_default
  on public.addresses (customer_id) where is_default;

alter table public.addresses enable row level security;

revoke all on public.addresses from anon, authenticated;
grant select, insert, update, delete on public.addresses to authenticated;

drop policy if exists addresses_own_read on public.addresses;
create policy addresses_own_read
  on public.addresses for select
  to authenticated
  using (customer_id = auth.uid() or public.is_platform_admin());

drop policy if exists addresses_own_write on public.addresses;
create policy addresses_own_write
  on public.addresses for insert
  to authenticated
  with check (customer_id = auth.uid());

drop policy if exists addresses_own_update on public.addresses;
create policy addresses_own_update
  on public.addresses for update
  to authenticated
  using (customer_id = auth.uid())
  with check (customer_id = auth.uid());

drop policy if exists addresses_own_delete on public.addresses;
create policy addresses_own_delete
  on public.addresses for delete
  to authenticated
  using (customer_id = auth.uid());

-- At most 10 addresses; the first one is the default; a new default replaces
-- the old one.
create or replace function public.addresses_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.phone := regexp_replace(new.phone, '\s', '', 'g');
  new.updated_at := now();

  if tg_op = 'INSERT' then
    if (select count(*) from public.addresses where customer_id = new.customer_id) >= 10 then
      raise exception 'too_many_addresses' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.addresses where customer_id = new.customer_id) then
      new.is_default := true;
    end if;
  end if;

  if new.is_default and (tg_op = 'INSERT' or not old.is_default) then
    update public.addresses
    set is_default = false
    where customer_id = new.customer_id and is_default and id <> new.id;
  end if;

  return new;
end;
$$;

revoke all on function public.addresses_rules() from public, anon, authenticated;

drop trigger if exists addresses_rules on public.addresses;
create trigger addresses_rules
  before insert or update on public.addresses
  for each row execute function public.addresses_rules();

drop trigger if exists audit_row on public.addresses;
create trigger audit_row
  after insert or update or delete on public.addresses
  for each row execute function public.audit_row();

-- Deleting the default address makes the newest remaining one the default.
create or replace function public.addresses_keep_default()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.is_default then
    update public.addresses
    set is_default = true
    where id = (
      select id from public.addresses
      where customer_id = old.customer_id
      order by created_at desc
      limit 1
    );
  end if;
  return null;
end;
$$;

revoke all on function public.addresses_keep_default() from public, anon, authenticated;

drop trigger if exists addresses_keep_default on public.addresses;
create trigger addresses_keep_default
  after delete on public.addresses
  for each row execute function public.addresses_keep_default();
