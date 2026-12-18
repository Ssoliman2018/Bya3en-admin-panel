/*
 * Bayya3een | بياعين — Placing an order (Phase 1, step 2)
 *
 * The customer app calls place_order(); it never writes to orders itself.
 *
 *   - Prices are fixed at the moment of purchase: every line keeps the
 *     product name, list price, price paid, the merchant's price and the
 *     charged weight, so later product edits never change an order.
 *   - Payment is always in advance (InstaPay or a mobile wallet). The stock is
 *     taken off the product right away and held for
 *     platform_settings.payment_hold_hours (2 by default).
 *   - The customer sends the transfer number from the app. One transfer number
 *     can only be used for one order. A sent number stops the timer; the
 *     employee checks it in step 3.
 *   - If no transfer number arrives in time, expire_unpaid_orders() (every 5
 *     minutes) cancels the order and puts the stock back.
 *   - The customer can cancel an order that is still waiting for payment.
 *
 * Link purchases (affiliate split) come in phase 3; cash on delivery is gone.
 */

-- ── payment methods ───────────────────────────────────────────────────────
-- New enum values cannot be used in this same transaction outside function
-- bodies, so nothing below writes them directly.
alter type public.payment_method add value if not exists 'instapay';

alter table public.platform_settings
  add column if not exists instapay_address text
    check (instapay_address is null or length(btrim(instapay_address)) between 3 and 80),
  add column if not exists wallet_number text
    check (wallet_number is null or wallet_number ~ '^01[0125][0-9]{8}$'),
  add column if not exists max_unpaid_orders integer not null default 3
    check (max_unpaid_orders between 1 and 10);

comment on column public.platform_settings.instapay_address is
  'Where customers send InstaPay transfers (address or phone). Empty = InstaPay closed.';
comment on column public.platform_settings.wallet_number is
  'Mobile wallet number customers transfer to. Empty = wallet closed.';
comment on column public.platform_settings.max_unpaid_orders is
  'Orders one customer may have waiting for payment at the same time.';

-- ── orders: new columns ───────────────────────────────────────────────────
alter table public.orders
  add column if not exists customer_id uuid references public.customers (id) on delete set null,
  add column if not exists request_id uuid,
  add column if not exists governorate_id text references public.governorates (id),
  add column if not exists shipping_address jsonb,
  add column if not exists list_total_egp numeric(12, 2) check (list_total_egp >= 0),
  add column if not exists discount_egp numeric(12, 2) not null default 0 check (discount_egp >= 0),
  add column if not exists service_fee_pct numeric(5, 2) not null default 0,
  add column if not exists service_fee_egp numeric(12, 2) not null default 0 check (service_fee_egp >= 0),
  add column if not exists charged_weight_kg numeric(9, 3),
  add column if not exists delivery_days_min integer,
  add column if not exists delivery_days_max integer,
  add column if not exists payment_status text not null default 'awaiting',
  add column if not exists payment_due_at timestamptz,
  add column if not exists payment_reference text,
  add column if not exists payment_submitted_at timestamptz,
  add column if not exists cancel_reason text;

alter table public.orders drop constraint if exists orders_payment_status_valid;
alter table public.orders add constraint orders_payment_status_valid
  check (payment_status in ('awaiting', 'submitted', 'paid', 'expired', 'cancelled', 'refunded'));

alter table public.orders drop constraint if exists orders_cancel_reason_valid;
alter table public.orders add constraint orders_cancel_reason_valid
  check (cancel_reason is null or cancel_reason in ('payment_timeout', 'customer', 'admin'));

-- Sample orders from before this step: paid unless still new or cancelled.
-- They have no payment_due_at, so the timer never touches them.
update public.orders
   set payment_status = case status
         when 'new' then 'awaiting'
         when 'cancelled' then 'cancelled'
         else 'paid'
       end
 where customer_id is null;

create unique index if not exists orders_customer_request_key
  on public.orders (customer_id, request_id) where request_id is not null;
create unique index if not exists orders_payment_reference_key
  on public.orders (payment_method, payment_reference) where payment_reference is not null;
create index if not exists orders_customer_idx on public.orders (customer_id, created_at desc);
create index if not exists orders_payment_due_idx
  on public.orders (payment_due_at) where payment_status = 'awaiting';

-- ── order_items: the snapshot ─────────────────────────────────────────────
alter table public.order_items
  add column if not exists list_price_egp numeric(12, 2) check (list_price_egp >= 0),
  add column if not exists line_total_egp numeric(12, 2) check (line_total_egp >= 0),
  -- What the merchant gets per piece (merchant products only).
  add column if not exists seller_price_egp numeric(12, 2) check (seller_price_egp >= 0),
  add column if not exists category_id text,
  add column if not exists owner_type text,
  add column if not exists charged_weight_kg numeric(9, 3);

-- ── order codes ───────────────────────────────────────────────────────────
create sequence if not exists public.order_code_seq start 100001;

-- ── customers read their own orders ───────────────────────────────────────
drop policy if exists orders_customer_read on public.orders;
create policy orders_customer_read on public.orders
  for select to authenticated
  using (customer_id = auth.uid());

drop policy if exists order_items_customer_read on public.order_items;
create policy order_items_customer_read on public.order_items
  for select to authenticated
  using (exists (
    select 1 from public.orders o
     where o.id = order_items.order_id and o.customer_id = auth.uid()
  ));

-- ── helpers ───────────────────────────────────────────────────────────────
create or replace function public.order_restock(p_order_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.products p
     set stock = p.stock + i.qty
    from public.order_items i
   where i.order_id = p_order_id
     and i.product_id = p.id;
$$;

revoke all on function public.order_restock(uuid) from public, anon, authenticated;

-- What the checkout screen shows under "how to pay".
create or replace function public.payment_options()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'hold_hours', s.payment_hold_hours,
    'methods', coalesce(jsonb_agg(m.obj) filter (where m.obj is not null), '[]'::jsonb)
  )
  from public.platform_settings s
  left join lateral (
    values
      (case when s.instapay_address is not null
            then jsonb_build_object('method', 'instapay', 'pay_to', s.instapay_address) end),
      (case when s.wallet_number is not null
            then jsonb_build_object('method', 'wallet', 'pay_to', s.wallet_number) end)
  ) as m(obj) on true
  where s.id = 'default'
  group by s.payment_hold_hours;
$$;

revoke all on function public.payment_options() from public;
grant execute on function public.payment_options() to anon, authenticated;

-- ── place_order ───────────────────────────────────────────────────────────
create or replace function public.place_order(
  p_items jsonb,
  p_address_id uuid,
  p_payment_method text,
  p_expected_total numeric,
  p_request_id uuid,
  p_notes text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_customer public.customers;
  v_address public.addresses;
  v_settings public.platform_settings;
  v_existing public.orders;
  v_ids uuid[];
  v_quote jsonb;
  v_line jsonb;
  v_order public.orders;
  v_pay_to text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;

  select * into v_customer from public.customers where id = v_uid;
  if not found then
    raise exception 'profile_required' using errcode = 'P0001';
  end if;

  if p_request_id is null then
    raise exception 'request_id_required' using errcode = 'P0001';
  end if;

  -- Same tap sent twice (bad network): hand back the first order.
  select * into v_existing from public.orders
   where customer_id = v_uid and request_id = p_request_id;
  if found then
    return jsonb_build_object(
      'order_id', v_existing.id, 'code', v_existing.code,
      'total_egp', v_existing.total_egp, 'payment_method', v_existing.payment_method,
      'payment_due_at', v_existing.payment_due_at, 'repeated', true
    );
  end if;

  select * into v_settings from public.platform_settings where id = 'default';

  v_pay_to := case p_payment_method
    when 'instapay' then v_settings.instapay_address
    when 'wallet' then v_settings.wallet_number
  end;
  if v_pay_to is null then
    raise exception 'payment_method_unavailable' using errcode = 'P0001';
  end if;

  select * into v_address from public.addresses
   where id = p_address_id and customer_id = v_uid;
  if not found then
    raise exception 'address_not_found' using errcode = 'P0001';
  end if;

  if p_notes is not null and length(p_notes) > 500 then
    raise exception 'notes_too_long' using errcode = 'P0001';
  end if;

  -- One customer at a time: serialises the unpaid-orders count below.
  perform 1 from public.customers where id = v_uid for update;

  if (select count(*) from public.orders
       where customer_id = v_uid and payment_status = 'awaiting') >= v_settings.max_unpaid_orders then
    raise exception 'too_many_unpaid' using errcode = 'P0001';
  end if;

  -- Lock the products (fixed order, so two checkouts cannot deadlock), then
  -- price the cart from what is committed now.
  begin
    select array_agg(distinct (e ->> 'product_id')::uuid order by (e ->> 'product_id')::uuid)
      into v_ids
      from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]' end) e;
  exception when invalid_text_representation then
    raise exception 'product_unavailable' using errcode = 'P0001';
  end;
  perform 1 from public.products where id = any (coalesce(v_ids, '{}')) order by id for update;

  v_quote := public.quote_cart(p_items, v_address.governorate_id);

  if p_expected_total is null or (v_quote ->> 'total_egp')::numeric <> p_expected_total then
    raise exception 'price_changed' using errcode = 'P0001', detail = v_quote::text;
  end if;

  insert into public.orders (
    code, customer_id, request_id, customer_name, governorate, governorate_id,
    shipping_address, payment_method, status, payment_status, payment_due_at,
    list_total_egp, discount_egp, subtotal_egp, shipping_fee_egp,
    service_fee_pct, service_fee_egp, total_egp, charged_weight_kg,
    delivery_days_min, delivery_days_max, notes
  ) values (
    'BY-' || nextval('public.order_code_seq'), v_uid, p_request_id,
    v_customer.full_name, v_quote ->> 'governorate_ar', v_address.governorate_id,
    jsonb_build_object(
      'recipient_name', v_address.recipient_name, 'phone', v_address.phone,
      'governorate_id', v_address.governorate_id, 'governorate_ar', v_quote ->> 'governorate_ar',
      'area', v_address.area, 'street', v_address.street, 'building', v_address.building,
      'floor', v_address.floor, 'apartment', v_address.apartment, 'landmark', v_address.landmark
    ),
    p_payment_method::public.payment_method, 'new', 'awaiting',
    now() + make_interval(hours => v_settings.payment_hold_hours),
    (v_quote ->> 'list_total_egp')::numeric, (v_quote ->> 'discount_egp')::numeric,
    (v_quote ->> 'subtotal_egp')::numeric, (v_quote ->> 'shipping_egp')::numeric,
    (v_quote ->> 'service_fee_pct')::numeric, (v_quote ->> 'service_fee_egp')::numeric,
    (v_quote ->> 'total_egp')::numeric, (v_quote ->> 'charged_weight_kg')::numeric,
    (v_quote ->> 'delivery_days_min')::integer, (v_quote ->> 'delivery_days_max')::integer,
    nullif(btrim(p_notes), '')
  )
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(v_quote -> 'lines') loop
    insert into public.order_items (
      order_id, product_id, merchant_id, product_name_ar, qty,
      list_price_egp, unit_price_egp, line_total_egp, seller_price_egp,
      category_id, owner_type, charged_weight_kg
    )
    select v_order.id, p.id, p.merchant_id, p.name_ar, (v_line ->> 'qty')::integer,
           (v_line ->> 'list_price_egp')::numeric, (v_line ->> 'unit_price_egp')::numeric,
           (v_line ->> 'line_total_egp')::numeric,
           case when p.owner_type = 'merchant' then p.seller_price_egp end,
           p.category_id, p.owner_type::text, (v_line ->> 'charged_weight_kg')::numeric
      from public.products p
     where p.id = (v_line ->> 'product_id')::uuid;

    update public.products
       set stock = stock - (v_line ->> 'qty')::integer
     where id = (v_line ->> 'product_id')::uuid;
  end loop;

  return jsonb_build_object(
    'order_id', v_order.id, 'code', v_order.code,
    'total_egp', v_order.total_egp, 'payment_method', v_order.payment_method,
    'pay_to', v_pay_to, 'payment_due_at', v_order.payment_due_at,
    'quote', v_quote, 'repeated', false
  );
end;
$$;

comment on function public.place_order(jsonb, uuid, text, numeric, uuid, text) is
  'Customer checkout: prices the cart again, fixes the prices, takes the stock and opens a payment window.';

revoke all on function public.place_order(jsonb, uuid, text, numeric, uuid, text) from public, anon;
grant execute on function public.place_order(jsonb, uuid, text, numeric, uuid, text) to authenticated;

-- ── the customer sends the transfer number ────────────────────────────────
create or replace function public.submit_payment_reference(p_order_id uuid, p_reference text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ref text := upper(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g'));
  v_order public.orders;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  if v_ref !~ '^[A-Z0-9-]{6,40}$' then
    raise exception 'invalid_reference' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders
   where id = p_order_id and customer_id = auth.uid()
   for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_order.payment_status <> 'awaiting' then
    raise exception 'payment_not_awaited' using errcode = 'P0001', detail = v_order.payment_status;
  end if;
  if v_order.payment_due_at is not null and v_order.payment_due_at < now() then
    raise exception 'payment_window_closed' using errcode = 'P0001';
  end if;

  begin
    update public.orders
       set payment_reference = v_ref,
           payment_submitted_at = now(),
           payment_status = 'submitted',
           updated_at = now()
     where id = v_order.id;
  exception when unique_violation then
    raise exception 'reference_used' using errcode = 'P0001';
  end;

  return jsonb_build_object('order_id', v_order.id, 'payment_status', 'submitted', 'payment_reference', v_ref);
end;
$$;

revoke all on function public.submit_payment_reference(uuid, text) from public, anon;
grant execute on function public.submit_payment_reference(uuid, text) to authenticated;

-- ── the customer cancels before paying ────────────────────────────────────
create or replace function public.cancel_my_order(p_order_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders
   where id = p_order_id and customer_id = auth.uid()
   for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_order.payment_status <> 'awaiting' or v_order.status <> 'new' then
    raise exception 'cannot_cancel' using errcode = 'P0001', detail = v_order.payment_status;
  end if;

  update public.orders
     set status = 'cancelled', payment_status = 'cancelled', cancel_reason = 'customer',
         cancelled_at = now(), updated_at = now()
   where id = v_order.id;
  update public.order_items set status = 'cancelled', updated_at = now() where order_id = v_order.id;
  perform public.order_restock(v_order.id);

  return jsonb_build_object('order_id', v_order.id, 'status', 'cancelled');
end;
$$;

revoke all on function public.cancel_my_order(uuid) from public, anon;
grant execute on function public.cancel_my_order(uuid) to authenticated;

-- ── the timer ─────────────────────────────────────────────────────────────
create or replace function public.expire_unpaid_orders()
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select id from public.orders
     where payment_status = 'awaiting'
       and payment_due_at < now()
     order by payment_due_at
     for update skip locked
  loop
    update public.orders
       set status = 'cancelled', payment_status = 'expired', cancel_reason = 'payment_timeout',
           cancelled_at = now(), updated_at = now()
     where id = v_id;
    update public.order_items set status = 'cancelled', updated_at = now() where order_id = v_id;
    perform public.order_restock(v_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.expire_unpaid_orders() from public, anon, authenticated;

create extension if not exists pg_cron;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'bayya3een-expire-unpaid-orders';
  perform cron.schedule(
    'bayya3een-expire-unpaid-orders',
    '*/5 * * * *',
    'select public.expire_unpaid_orders()'
  );
end;
$$;
