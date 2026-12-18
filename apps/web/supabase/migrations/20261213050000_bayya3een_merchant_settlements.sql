-- Bayya3een · phase 2: merchant settlements from the money ledger.
--
-- What a merchant is owed is the merchant_payable account of the ledger: credited when an order is delivered,
-- debited when a return comes back. A delivery's money becomes ready once the return window has passed; a return
-- is deducted in the same settlement as (or the one after) its delivery.
--
-- Every Saturday (and on demand by finance) prepare_merchant_settlements() bundles each merchant's ready entries
-- into one settlement. Merchants whose documents are overdue are held. Only the Super Admin pays a settlement,
-- oldest first, with the transfer reference; that posts  Dr merchant_payable / Cr cash  to the ledger.
--
-- The settlements that were already in the table are demo data from the prototype: they are kept as "legacy",
-- shown apart and never paid through the ledger.

-- ── ledger: a payout entry kind ───────────────────────────────────────────
alter table public.ledger_entries drop constraint if exists ledger_entries_kind_check;
alter table public.ledger_entries add constraint ledger_entries_kind_check check (kind in (
  'payment_received', 'order_delivered', 'order_cancelled_paid', 'order_refunded',
  'return_received', 'return_refunded', 'reversal', 'merchant_payout'
));

-- ── settlements ───────────────────────────────────────────────────────────
create sequence if not exists public.merchant_settlement_seq start 1001;

alter table public.merchant_settlements
  add column if not exists legacy boolean not null default false,
  add column if not exists seq_no bigint,
  add column if not exists entries_count int not null default 0,
  add column if not exists payout_method text,
  add column if not exists payout_account text,
  add column if not exists payout_reference text,
  add column if not exists paid_by uuid references auth.users (id) on delete set null,
  add column if not exists paid_by_name text,
  add column if not exists payout_entry_id uuid references public.ledger_entries (id) on delete restrict;

update public.merchant_settlements set legacy = true where seq_no is null and not legacy;

create unique index if not exists merchant_settlements_seq_no on public.merchant_settlements (seq_no)
  where seq_no is not null;

comment on column public.merchant_settlements.legacy is 'Prototype demo row: shown apart, never paid through the ledger.';

-- Which ledger entries each settlement pays. An entry is settled at most once per merchant.
create table if not exists public.merchant_settlement_entries (
  settlement_id uuid not null references public.merchant_settlements (id) on delete restrict,
  entry_id uuid not null references public.ledger_entries (id) on delete restrict,
  merchant_id uuid not null references public.merchants (id) on delete restrict,
  amount numeric(14, 2) not null,
  primary key (entry_id, merchant_id)
);

create index if not exists merchant_settlement_entries_settlement_idx
  on public.merchant_settlement_entries (settlement_id);

alter table public.merchant_settlement_entries enable row level security;
revoke all on public.merchant_settlement_entries from anon, authenticated;
grant select on public.merchant_settlement_entries to authenticated;

-- Reads only: settlements are written by the functions below.
drop policy if exists merchant_settlements_admin_all on public.merchant_settlements;
drop policy if exists merchant_settlements_admin_read on public.merchant_settlements;
create policy merchant_settlements_admin_read on public.merchant_settlements
  for select to authenticated
  using (public.is_super_admin() or public.admin_section_access('finance') <> 'none');

revoke insert, update, delete on public.merchant_settlements from anon, authenticated;

drop policy if exists merchant_settlement_entries_read on public.merchant_settlement_entries;
create policy merchant_settlement_entries_read on public.merchant_settlement_entries
  for select to authenticated
  using (
    merchant_id = public.current_merchant_id()
    or public.is_super_admin()
    or public.admin_section_access('finance') <> 'none'
  );

-- ── what is ready and what is waiting ─────────────────────────────────────
-- A merchant's unsettled merchant_payable entries, per entry. ready = the order's return window has passed.
create or replace function public.merchant_unsettled(p_merchant uuid)
returns table (entry_id uuid, kind text, order_id uuid, amount numeric, ready boolean)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.kind, e.order_id, sum(l.credit - l.debit),
         bool_and(o.delivered_at + make_interval(days => coalesce(
           (select ps.return_window_days from public.platform_settings ps limit 1), 14)) <= now())
    from public.ledger_lines l
    join public.ledger_entries e on e.id = l.entry_id
    join public.orders o on o.id = e.order_id
   where l.account = 'merchant_payable'
     and l.merchant_id = p_merchant
     and e.kind in ('order_delivered', 'return_received')
     and o.delivered_at is not null
     and not exists (
       select 1 from public.merchant_settlement_entries se where se.entry_id = e.id and se.merchant_id = p_merchant
     )
   group by e.id, e.kind, e.order_id;
$$;

revoke all on function public.merchant_unsettled(uuid) from public, anon, authenticated;

-- What the merchant panel shows: ready for the next settlement, still in the return window, in settlements
-- waiting to be paid, and whether payouts are held.
create or replace function public.merchant_payout_summary(p_merchant uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ready', coalesce((select sum(u.amount) from public.merchant_unsettled(p_merchant) u where u.ready), 0),
    'waiting', coalesce((select sum(u.amount) from public.merchant_unsettled(p_merchant) u where not u.ready), 0),
    'due', coalesce((select sum(s.net_egp) from public.merchant_settlements s
                      where s.merchant_id = p_merchant and s.status = 'due' and not s.legacy), 0),
    'paid', coalesce((select sum(s.net_egp) from public.merchant_settlements s
                       where s.merchant_id = p_merchant and s.status = 'paid' and not s.legacy), 0),
    'held', public.merchant_docs_overdue(p_merchant),
    'windowDays', coalesce((select ps.return_window_days from public.platform_settings ps limit 1), 14),
    'method', m.payout_method,
    'account', m.payout_account_masked
  )
  from public.merchants m where m.id = p_merchant;
$$;

revoke all on function public.merchant_payout_summary(uuid) from public, anon, authenticated;

-- ── prepare (weekly job, or finance on demand) ────────────────────────────
create or replace function public.prepare_merchant_settlements()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_m public.merchants%rowtype;
  v_net numeric;
  v_earned numeric;
  v_returns numeric;
  v_count int;
  v_gross numeric;
  v_seq bigint;
  v_id uuid;
  v_created int := 0;
  v_held int := 0;
  v_total numeric := 0;
begin
  -- The cron job runs without a user; a person needs finance edit access or Super Admin.
  if auth.uid() is not null and not (public.is_super_admin() or public.admin_section_access('finance') = 'edit') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('bayya3een_settlements'));

  for v_m in
    select m.* from public.merchants m
     where exists (select 1 from public.ledger_lines l where l.account = 'merchant_payable' and l.merchant_id = m.id)
     order by m.created_at
  loop
    select coalesce(sum(u.amount), 0),
           coalesce(sum(u.amount) filter (where u.kind = 'order_delivered'), 0),
           coalesce(-sum(u.amount) filter (where u.kind = 'return_received'), 0),
           count(*)
      into v_net, v_earned, v_returns, v_count
      from public.merchant_unsettled(v_m.id) u where u.ready;
    continue when v_net <= 0;

    if public.merchant_docs_overdue(v_m.id) then
      v_held := v_held + 1;
      continue;
    end if;

    -- What customers paid for this merchant's items in those deliveries; the difference is Bayya3een's discount.
    select coalesce(sum(oi.unit_price_egp * oi.qty), 0) into v_gross
      from public.order_items oi
     where oi.merchant_id = v_m.id
       and oi.order_id in (select u.order_id from public.merchant_unsettled(v_m.id) u
                            where u.ready and u.kind = 'order_delivered');

    v_seq := nextval('public.merchant_settlement_seq');
    insert into public.merchant_settlements (
      code, seq_no, merchant_id, merchant_name, period_label, gross_egp, fee_egp, refund_egp, net_egp, status,
      entries_count, payout_method, payout_account
    ) values (
      'ST-' || v_seq, v_seq, v_m.id, v_m.store_name, 'لحد ' || to_char(current_date, 'DD/MM/YYYY'),
      v_gross, greatest(v_gross - v_earned, 0), v_returns, v_net, 'due',
      v_count, v_m.payout_method, coalesce(v_m.payout_account, v_m.payout_account_masked)
    )
    returning id into v_id;

    insert into public.merchant_settlement_entries (settlement_id, entry_id, merchant_id, amount)
    select v_id, u.entry_id, v_m.id, u.amount from public.merchant_unsettled(v_m.id) u where u.ready;

    v_created := v_created + 1;
    v_total := v_total + v_net;
  end loop;

  return jsonb_build_object('created', v_created, 'held', v_held, 'total', v_total);
end;
$$;

revoke all on function public.prepare_merchant_settlements() from public, anon;
grant execute on function public.prepare_merchant_settlements() to authenticated;

-- ── pay (Super Admin only, oldest first) ──────────────────────────────────
create or replace function public.pay_merchant_settlement(p_settlement uuid, p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.merchant_settlements%rowtype;
  v_m public.merchants%rowtype;
  v_ref text := nullif(btrim(coalesce(p_reference, '')), '');
  v_sum numeric;
  v_older text;
  v_entry uuid;
begin
  if not public.is_super_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('bayya3een_settlements'));

  select * into v_s from public.merchant_settlements s where s.id = p_settlement for update;
  if not found or v_s.legacy then
    raise exception 'settlement_not_found' using errcode = '22023';
  end if;
  if v_s.status <> 'due' then
    raise exception 'already_paid' using errcode = '22023';
  end if;
  if v_ref is null or length(v_ref) < 3 or length(v_ref) > 60 then
    raise exception 'reference_required' using errcode = '22023';
  end if;
  if public.merchant_docs_overdue(v_s.merchant_id) then
    raise exception 'docs_overdue' using errcode = '22023';
  end if;
  -- Paid to the merchant's payout account as it is now (they may have added or changed it since).
  select * into v_m from public.merchants m where m.id = v_s.merchant_id;
  if coalesce(v_m.payout_account, v_m.payout_account_masked) is null or v_m.payout_method is null then
    raise exception 'no_payout_account' using errcode = '22023';
  end if;

  -- Oldest first; a settlement that cannot be paid yet (documents overdue, no payout account) does not block.
  select s.code into v_older
    from public.merchant_settlements s
   where s.status = 'due' and not s.legacy and s.seq_no < v_s.seq_no
     and not public.merchant_docs_overdue(s.merchant_id)
     and exists (select 1 from public.merchants m where m.id = s.merchant_id and m.payout_method is not null
                   and coalesce(m.payout_account, m.payout_account_masked) is not null)
   order by s.seq_no
   limit 1;
  if v_older is not null then
    raise exception 'older_first' using errcode = '22023', detail = v_older;
  end if;

  select sum(se.amount) into v_sum from public.merchant_settlement_entries se where se.settlement_id = v_s.id;
  if v_sum is distinct from v_s.net_egp then
    raise exception 'settlement_mismatch' using errcode = 'P0001', detail = v_s.code;
  end if;

  v_entry := public.ledger_post('merchant_payout', null, null,
    format('تسوية %s · %s · مرجع التحويل %s', v_s.code, v_s.merchant_name, v_ref),
    jsonb_build_array(
      jsonb_build_object('account', 'merchant_payable', 'merchant_id', v_s.merchant_id, 'debit', v_s.net_egp),
      jsonb_build_object('account', case v_m.payout_method when 'wallet' then 'cash_wallet' else 'cash_instapay' end,
        'credit', v_s.net_egp)
    ));

  update public.merchant_settlements s
     set status = 'paid', settled_at = current_date, payout_reference = v_ref, paid_by = auth.uid(),
         payout_method = v_m.payout_method, payout_account = coalesce(v_m.payout_account, v_m.payout_account_masked),
         paid_by_name = public.admin_name(), payout_entry_id = v_entry
   where s.id = v_s.id;

  return jsonb_build_object('code', v_s.code, 'entry', (select e.code from public.ledger_entries e where e.id = v_entry));
end;
$$;

revoke all on function public.pay_merchant_settlement(uuid, text) from public, anon;
grant execute on function public.pay_merchant_settlement(uuid, text) to authenticated;

-- ── merchant dashboard: payout summary and transfer reference ─────────────
create or replace function public.merchant_dashboard(p_merchant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_m public.merchants%rowtype;
  v_reason text;
begin
  p_merchant := public.require_merchant_id();
  select * into v_m from public.merchants m where m.id = p_merchant;
  if not found then
    raise exception 'invalid_merchant';
  end if;
  v_reason := public.merchant_hidden_reason(p_merchant);

  return jsonb_build_object(
    'today', current_date,
    'merchant', jsonb_build_object(
      'id', v_m.id,
      'store', v_m.store_name,
      'legal', v_m.legal_name,
      'contact', v_m.contact_name,
      'kind', v_m.business_kind,
      'cr', v_m.cr_number,
      'city', coalesce(nullif(concat_ws('، ', v_m.area, v_m.governorate), ''), v_m.city),
      'category', v_m.category_id,
      'fee', v_m.marketplace_fee_pct,
      'status', v_m.status,
      'rejection', v_m.rejection_reason
    ),
    'policy', (
      select jsonb_build_object('expiry', p.merchant_expiry, 'grace', p.merchant_grace, 'reminders', p.reminders)
      from public.subscription_policy p where p.id = 'default'
    ),
    'subscription', (
      select jsonb_build_object(
        'id', s.id, 'code', s.code, 'packageId', s.package_id, 'name', s.package_name, 'price', s.price_egp,
        'days', s.days, 'limit', s.product_limit, 'features', to_jsonb(s.features), 'status', s.status,
        'autoRenew', s.auto_renew, 'startsAt', s.starts_at, 'endsAt', s.ends_at,
        'scheduled', s.scheduled_package_id,
        'legacy', coalesce(pk.is_active and pk.price_egp <> s.price_egp, false),
        'history', s.history
      )
      from public.subscriptions s
      left join public.subscription_packages pk on pk.id = s.package_id
      where s.party_type = 'merchant' and s.owner_code = p_merchant::text
      order by s.ends_at desc limit 1
    ),
    'packages', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', pk.id, 'name', pk.name_en, 'ar', pk.name_ar, 'price', pk.price_egp, 'days', pk.days,
          'limit', pk.product_limit, 'fair', pk.fair_use_limit, 'features', to_jsonb(pk.features))
        order by pk.price_egp)
      from public.subscription_packages pk
      where pk.party_type = 'merchant' and pk.is_active
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name_ar,
          'minDiscount', c.discount_min_pct, 'maxDiscount', c.discount_max_pct) order by c.sort_order, c.id)
      from public.categories c where c.is_active
    ), '[]'::jsonb),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'name', p.name_ar, 'category', p.category_id, 'categoryName', c.name_ar,
          'price', p.price_egp, 'sellerPrice', p.seller_price_egp, 'old', p.compare_at_price_egp,
          'stock', p.stock, 'rate', p.commission_rate, 'discount', p.discount_pct,
          'status', p.status, 'paused', p.is_paused, 'code', p.submission_code, 'submittedAt', p.submitted_at,
          'note', p.rejection_reason,
          'photo', (select pm.url from public.product_media pm where pm.product_id = p.id
                    order by pm.sort_order limit 1),
          'hiddenReason', case
            when p.status not in ('live', 'hidden') then null
            when v_reason is not null then v_reason
            when p.status = 'hidden' or p.is_hidden then 'مخفي من بياعين'
            when p.is_paused then 'التاجر وقفه مؤقتاً'
          end)
        order by p.created_at desc)
      from public.products p
      left join public.categories c on c.id = p.category_id
      where p.merchant_id = p_merchant
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', oi.id, 'order', o.code, 'date', o.created_at, 'productId', oi.product_id,
          'name', oi.product_name_ar, 'options', oi.options_ar, 'qty', oi.qty, 'price', oi.unit_price_egp,
          'sellerPrice', coalesce(oi.seller_price_egp, oi.unit_price_egp),
          'returnedQty', public.order_item_returned_qty(oi.id),
          'status', oi.status, 'orderStatus', o.status,
          'paidAt', o.payment_confirmed_at, 'shippedAt', o.shipped_at, 'deliveredAt', o.delivered_at,
          'courier', o.courier_name, 'tracking', o.tracking_number,
          'customer', btrim(split_part(o.customer_name, ' ', 1) || ' '
            || coalesce(nullif(left(split_part(o.customer_name, ' ', 2), 1), '') || '.', '')),
          'gov', o.governorate,
          'others', (select count(distinct coalesce(x.merchant_id::text, 'bayya3een'))
                     from public.order_items x
                     where x.order_id = o.id and x.merchant_id is distinct from p_merchant))
        order by o.created_at desc, oi.created_at)
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.merchant_id = p_merchant
        -- The merchant only sees an order once Bayya3een has confirmed the customer's payment.
        and (o.payment_status = 'paid' or o.payment_confirmed_at is not null)
    ), '[]'::jsonb),
    'settlements', coalesce((
      select jsonb_agg(jsonb_build_object(
          'code', st.code, 'period', st.period_label, 'gross', st.gross_egp, 'fee', st.fee_egp,
          'refund', st.refund_egp, 'net', st.net_egp, 'status', st.status, 'settledAt', st.settled_at,
          'reference', st.payout_reference, 'legacy', st.legacy)
        order by st.created_at desc, st.code)
      from public.merchant_settlements st where st.merchant_id = p_merchant
    ), '[]'::jsonb),
    'payout', public.merchant_payout_summary(p_merchant),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'invoice', sp.invoice_code, 'pkg', sp.package_name, 'kind', sp.kind, 'amount', sp.amount_egp,
          'method', sp.method, 'status', sp.status, 'date', sp.paid_at)
        order by sp.paid_at desc, sp.created_at desc)
      from public.subscription_payments sp
      where sp.party_type = 'merchant' and sp.owner_code = p_merchant::text
    ), '[]'::jsonb)
  );
end;
$function$;

-- ── weekly job: Saturday 06:00 UTC (08:00 Cairo) ──────────────────────────
create extension if not exists pg_cron;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'bayya3een-merchant-settlements';
  perform cron.schedule(
    'bayya3een-merchant-settlements',
    '0 6 * * 6',
    'select public.prepare_merchant_settlements()'
  );
end;
$$;
