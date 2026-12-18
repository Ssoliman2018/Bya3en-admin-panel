/*
 * Bayya3een | بياعين — Platform settings and governorates (Phase 0)
 *
 * Decision: every business number is a setting the team changes without a
 * developer. This adds:
 *   - platform_settings: one row with the fees and durations from the
 *     decisions (service fee 0.5%, stock held 2 hours, manual payment
 *     confirmation for the first 50 orders, commission released after the
 *     return window + 7 days, merchant documents within 30 days, first 50
 *     merchants free for 3 months).
 *   - governorates: all 27, each open or closed, with delivery days and
 *     shipping prices. Prices and days stay empty until the shipping company
 *     contract sets them.
 *
 * Admins read both; only Super Admins change them. Every change is in the
 * audit log. The discount split per category lives on categories.
 */

-- ---------------------------------------------------------------------------
-- Platform settings (single row)
-- ---------------------------------------------------------------------------
create table if not exists public.platform_settings (
  id text primary key default 'default' check (id = 'default'),
  service_fee_pct numeric(4, 2) not null default 0.5 check (service_fee_pct between 0 and 5),
  payment_hold_hours integer not null default 2 check (payment_hold_hours between 1 and 48),
  manual_payment_confirm_orders integer not null default 50 check (manual_payment_confirm_orders between 0 and 100000),
  return_window_days integer not null default 14 check (return_window_days between 1 and 60),
  commission_release_extra_days integer not null default 7 check (commission_release_extra_days between 0 and 60),
  merchant_docs_grace_days integer not null default 30 check (merchant_docs_grace_days between 1 and 180),
  merchant_free_trial_count integer not null default 50 check (merchant_free_trial_count between 0 and 100000),
  merchant_free_trial_months integer not null default 3 check (merchant_free_trial_months between 0 and 24),
  updated_at timestamptz not null default now()
);

comment on table public.platform_settings is 'Business numbers the team can change. One row, id = default.';
comment on column public.platform_settings.service_fee_pct is 'Service fee on the buyer, % of the order, on link and direct purchases.';
comment on column public.platform_settings.payment_hold_hours is 'Stock is held this long; unpaid orders are cancelled after it.';
comment on column public.platform_settings.manual_payment_confirm_orders is 'Payments are confirmed by hand for this many first orders.';
comment on column public.platform_settings.commission_release_extra_days is 'Commission becomes available after the return window plus these days.';

insert into public.platform_settings (id) values ('default') on conflict (id) do nothing;

alter table public.platform_settings enable row level security;

revoke all on public.platform_settings from anon;
grant select, update on public.platform_settings to authenticated;

drop policy if exists platform_settings_admin_read on public.platform_settings;
create policy platform_settings_admin_read
  on public.platform_settings for select
  to authenticated
  using (public.is_platform_admin());

drop policy if exists platform_settings_super_update on public.platform_settings;
create policy platform_settings_super_update
  on public.platform_settings for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- The commission engine's "available after delivery" days follow the
-- decision: return window + extra days.
create or replace function public.platform_settings_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.commission_settings
  set hold_days = new.return_window_days + new.commission_release_extra_days,
      updated_at = now()
  where id = 'default'
    and hold_days is distinct from new.return_window_days + new.commission_release_extra_days;
  return null;
end;
$$;

revoke all on function public.platform_settings_sync() from public, anon, authenticated;

drop trigger if exists platform_settings_sync on public.platform_settings;
create trigger platform_settings_sync
  after insert or update on public.platform_settings
  for each row execute function public.platform_settings_sync();

drop trigger if exists audit_row on public.platform_settings;
create trigger audit_row
  after insert or update or delete on public.platform_settings
  for each row execute function public.audit_row();

-- Apply the sync once for the row inserted above.
update public.platform_settings set updated_at = now() where id = 'default';

-- ---------------------------------------------------------------------------
-- Governorates
-- ---------------------------------------------------------------------------
create table if not exists public.governorates (
  id text primary key,
  name_ar text not null unique,
  sort_order integer not null default 0,
  is_open boolean not null default true,
  delivery_days_min integer check (delivery_days_min between 1 and 30),
  delivery_days_max integer check (delivery_days_max between 1 and 30),
  shipping_base_egp numeric(10, 2) check (shipping_base_egp >= 0),
  shipping_extra_kg_egp numeric(10, 2) check (shipping_extra_kg_egp >= 0),
  bulky_surcharge_egp numeric(10, 2) check (bulky_surcharge_egp >= 0),
  updated_at timestamptz not null default now(),
  constraint governorates_delivery_days_order
    check (delivery_days_min is null or delivery_days_max is null or delivery_days_min <= delivery_days_max)
);

comment on column public.governorates.shipping_base_egp is 'Shipping price for an order up to 1 kg to this governorate.';
comment on column public.governorates.shipping_extra_kg_egp is 'Added for each extra kg (or part of one).';
comment on column public.governorates.bulky_surcharge_egp is 'Added once when the order has a bulky item.';

insert into public.governorates (id, name_ar, sort_order) values
  ('cairo', 'القاهرة', 1),
  ('giza', 'الجيزة', 2),
  ('alexandria', 'الإسكندرية', 3),
  ('qalyubia', 'القليوبية', 4),
  ('dakahlia', 'الدقهلية', 5),
  ('sharqia', 'الشرقية', 6),
  ('gharbia', 'الغربية', 7),
  ('monufia', 'المنوفية', 8),
  ('beheira', 'البحيرة', 9),
  ('kafr_el_sheikh', 'كفر الشيخ', 10),
  ('damietta', 'دمياط', 11),
  ('port_said', 'بورسعيد', 12),
  ('ismailia', 'الإسماعيلية', 13),
  ('suez', 'السويس', 14),
  ('faiyum', 'الفيوم', 15),
  ('beni_suef', 'بني سويف', 16),
  ('minya', 'المنيا', 17),
  ('asyut', 'أسيوط', 18),
  ('sohag', 'سوهاج', 19),
  ('qena', 'قنا', 20),
  ('luxor', 'الأقصر', 21),
  ('aswan', 'أسوان', 22),
  ('red_sea', 'البحر الأحمر', 23),
  ('new_valley', 'الوادي الجديد', 24),
  ('matrouh', 'مطروح', 25),
  ('north_sinai', 'شمال سيناء', 26),
  ('south_sinai', 'جنوب سيناء', 27)
on conflict (id) do nothing;

alter table public.governorates enable row level security;

revoke all on public.governorates from anon;
grant select on public.governorates to anon;
grant select, update on public.governorates to authenticated;

-- Apps can list the open governorates; admins see all of them.
-- Two policies: anon cannot call is_platform_admin().
drop policy if exists governorates_public_read on public.governorates;
create policy governorates_public_read
  on public.governorates for select
  to anon
  using (is_open);

drop policy if exists governorates_user_read on public.governorates;
create policy governorates_user_read
  on public.governorates for select
  to authenticated
  using (is_open or public.is_platform_admin());

drop policy if exists governorates_super_update on public.governorates;
create policy governorates_super_update
  on public.governorates for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop trigger if exists audit_row on public.governorates;
create trigger audit_row
  after insert or update or delete on public.governorates
  for each row execute function public.audit_row();
