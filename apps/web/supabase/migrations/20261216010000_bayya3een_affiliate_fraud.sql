-- Phase 3 · step 9: fraud checks on affiliate orders, real numbers for the admin, and product costs kept private.
--
-- A commission is checked when it is written. If the order looks like the affiliate's own (same phone, same
-- address, same device) or the same buyer keeps ordering through them, the commission is held: it follows the
-- order as usual but never becomes available until an admin clears it. Rejecting it cancels the commission;
-- if the order was already delivered, the amount goes back from the affiliate to Bayya3een's margin in the
-- ledger. Signals are hints for a person to review, not a verdict.

-- 1) Review fields ---------------------------------------------------------------------------------------------
alter table public.affiliate_commissions
  add column if not exists risk_reasons text[] not null default '{}',
  add column if not exists review_status text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_by_name text,
  add column if not exists review_note text;

alter table public.affiliate_commissions drop constraint if exists affiliate_commissions_review_status_check;
alter table public.affiliate_commissions add constraint affiliate_commissions_review_status_check
  check (review_status is null or review_status in ('held', 'cleared', 'rejected'));

create index if not exists affiliate_commissions_held_idx
  on public.affiliate_commissions (created_at desc) where review_status = 'held';

comment on column public.affiliate_commissions.review_status is
  'held: a fraud signal was found and an admin has to decide; cleared / rejected: the decision.';

-- An admin's rejection moves the commission back to Bayya3een's margin.
alter table public.ledger_entries drop constraint if exists ledger_entries_kind_check;
alter table public.ledger_entries add constraint ledger_entries_kind_check check (kind in (
  'payment_received', 'order_delivered', 'order_cancelled_paid', 'order_refunded', 'return_received',
  'return_refunded', 'merchant_payout', 'affiliate_payout', 'reversal', 'commission_voided'
));

-- 2) Signals ---------------------------------------------------------------------------------------------------
-- An Egyptian mobile number as 01xxxxxxxxx, whatever way it was typed.
create or replace function public.eg_mobile(p text)
returns text
language sql
immutable
as $$
  select case
    when d ~ '^01[0125][0-9]{8}$' then d
    when d ~ '^201[0125][0-9]{8}$' then substr(d, 2)
    when d ~ '^00201[0125][0-9]{8}$' then substr(d, 4)
    else null
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;

-- Street + building without spaces or case, to compare two addresses.
create or replace function public.address_key(p_governorate text, p_area text, p_street text, p_building text)
returns text
language sql
immutable
as $$
  select case when nullif(btrim(coalesce(p_street, '')), '') is null then null
    else coalesce(p_governorate::text, '') || '|' ||
         lower(regexp_replace(coalesce(p_area, '') || coalesce(p_street, '') || coalesce(p_building, ''), '[\s,.\-،]+', '', 'g'))
  end;
$$;

create or replace function public.affiliate_order_risks(p_affiliate uuid, p_order uuid, p_click uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_aff public.affiliates%rowtype;
  v_order public.orders%rowtype;
  v_reasons text[] := '{}';
  v_phone text;
  v_key text;
  v_visitor text;
  v_count int;
begin
  select * into v_aff from public.affiliates a where a.id = p_affiliate;
  select * into v_order from public.orders o where o.id = p_order;
  if v_aff.id is null or v_order.id is null then
    return v_reasons;
  end if;

  -- The buyer's phone is the affiliate's.
  v_phone := public.eg_mobile(v_order.shipping_address ->> 'phone');
  if v_aff.phone_hash is not null and (
       md5(v_phone) = v_aff.phone_hash
       or exists (select 1 from public.customers c
                   where c.id = v_order.customer_id and md5(public.eg_mobile(c.phone)) = v_aff.phone_hash)
     ) then
    v_reasons := v_reasons || 'رقم موبايل العميل هو رقم البيّاع'::text;
  end if;

  -- Delivered to an address the affiliate uses for their own orders.
  v_key := public.address_key(v_order.governorate_id, v_order.shipping_address ->> 'area',
                              v_order.shipping_address ->> 'street', v_order.shipping_address ->> 'building');
  if v_key is not null and v_aff.auth_user_id is not null and exists (
       select 1 from public.addresses ad
        where ad.customer_id = v_aff.auth_user_id
          and public.address_key(ad.governorate_id, ad.area, ad.street, ad.building) = v_key
     ) then
    v_reasons := v_reasons || 'الطلب رايح على عنوان البيّاع نفسه'::text;
  end if;

  -- Ordered from the device the affiliate opens their own links on.
  select c.visitor_hash into v_visitor from public.link_clicks c where c.id = p_click;
  if v_visitor is not null and exists (
       select 1 from public.link_clicks c
         join public.affiliate_links l on l.id = c.link_id
        where l.affiliate_id = p_affiliate and c.is_self and c.visitor_hash = v_visitor
     ) then
    v_reasons := v_reasons || 'الطلب من نفس جهاز البيّاع'::text;
  end if;

  -- Several accounts ordering through this affiliate from one device.
  if v_visitor is not null then
    select count(distinct o.customer_id) into v_count
      from public.affiliate_commissions ac
      join public.link_clicks c on c.id = ac.click_id
      join public.orders o on o.id = ac.order_id
     where ac.affiliate_id = p_affiliate and c.visitor_hash = v_visitor
       and o.customer_id is distinct from v_order.customer_id
       and ac.created_at > now() - interval '30 days';
    if v_count >= 1 then
      v_reasons := v_reasons || format('%s حسابات طلبت من نفس الجهاز', v_count + 1);
    end if;
  end if;

  -- The same buyer keeps ordering through this affiliate.
  select count(distinct ac.order_id) + 1 into v_count
    from public.affiliate_commissions ac
    join public.orders o on o.id = ac.order_id
   where ac.affiliate_id = p_affiliate and o.customer_id = v_order.customer_id
     and ac.order_id <> p_order and ac.status <> 'cancelled'
     and ac.created_at > now() - interval '30 days';
  if v_count >= 3 then
    v_reasons := v_reasons || format('نفس العميل طلب %s مرات من لينكات البيّاع في 30 يوم', v_count);
  end if;

  return v_reasons;
end;
$$;

revoke all on function public.affiliate_order_risks(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.commissions_check_risk()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.risk_reasons := public.affiliate_order_risks(new.affiliate_id, new.order_id, new.click_id);
  new.review_status := case when cardinality(new.risk_reasons) > 0 then 'held' end;
  return new;
end;
$$;

revoke all on function public.commissions_check_risk() from public, anon, authenticated;

drop trigger if exists affiliate_commissions_risk on public.affiliate_commissions;
create trigger affiliate_commissions_risk
  before insert on public.affiliate_commissions
  for each row execute function public.commissions_check_risk();

-- 3) A held commission waits for the admin ----------------------------------------------------------------------
create or replace function public.release_affiliate_commissions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.affiliate_commissions c
     set status = 'available'
   where c.status = 'confirmed'
     and c.available_at <= now()
     and c.review_status is distinct from 'held'
     and not exists (
       select 1 from public.order_return_items ri
         join public.order_returns r on r.id = ri.return_id
        where ri.order_item_id = c.order_item_id and r.status in ('requested', 'approved')
     );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.release_affiliate_commissions() from public, anon, authenticated;

-- 4) The admin's decision, for every held commission of one order ------------------------------------------------
create or replace function public.admin_review_affiliate_order(p_order_id uuid, p_decision text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_order public.orders%rowtype;
  v_ids uuid[];
  v_items uuid[];
  v_lines jsonb;
  v_amount numeric;
  v_entry uuid;
  v_code text;
begin
  if not (public.is_super_admin()
          or public.admin_section_access('affiliates') = 'edit'
          or public.admin_section_access('finance') = 'edit') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_decision not in ('clear', 'reject') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  if p_decision = 'reject' and char_length(coalesce(v_note, '')) < 5 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if char_length(coalesce(v_note, '')) > 300 then
    raise exception 'note_too_long' using errcode = '22023';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id for update;
  if v_order.id is null then
    raise exception 'order_not_found' using errcode = '22023';
  end if;

  select array_agg(c.id), array_agg(c.order_item_id)
    into v_ids, v_items
    from public.affiliate_commissions c
   where c.order_id = p_order_id and c.review_status = 'held' and c.status in ('pending', 'confirmed');
  if v_ids is null then
    raise exception 'nothing_to_review' using errcode = 'P0001';
  end if;

  if p_decision = 'clear' then
    update public.affiliate_commissions c
       set review_status = 'cleared', reviewed_at = now(), reviewed_by = auth.uid(),
           reviewed_by_name = public.admin_name(), review_note = v_note
     where c.id = any (v_ids);
    perform public.release_affiliate_commissions();
    return jsonb_build_object('count', cardinality(v_ids), 'decision', 'clear');
  end if;

  -- What the delivery entry already credited the affiliate, less returned pieces.
  select coalesce(jsonb_agg(l), '[]'::jsonb), coalesce(sum((l ->> 'debit')::numeric), 0)
    into v_lines, v_amount
    from (
      select jsonb_build_object('account', 'affiliate_payable', 'affiliate_id', c.affiliate_id,
                                'debit', sum(public.commission_value(c))) as l
        from public.affiliate_commissions c
       where c.id = any (v_ids) and c.status = 'confirmed'
       group by c.affiliate_id
    ) x;

  update public.affiliate_commissions c
     set status = 'cancelled', review_status = 'rejected', closed_at = now(),
         note = 'اتلغت بعد مراجعة الإدارة: ' || v_note,
         reviewed_at = now(), reviewed_by = auth.uid(), reviewed_by_name = public.admin_name(), review_note = v_note
   where c.id = any (v_ids);

  -- Later entries for these lines (delivery, returns) no longer pay the affiliate.
  update public.order_items oi set commission_egp = 0 where oi.id = any (v_items);

  if v_amount > 0 then
    v_entry := public.ledger_post(
      'commission_voided', p_order_id, null,
      'عمولة بيّاع اتلغت بعد المراجعة · ' || v_order.code,
      v_lines || jsonb_build_array(jsonb_build_object('account', 'marketplace_fee', 'credit', v_amount))
    );
    select e.code into v_code from public.ledger_entries e where e.id = v_entry;
  end if;

  return jsonb_build_object('count', cardinality(v_ids), 'decision', 'reject', 'entry', v_code);
end;
$$;

revoke all on function public.admin_review_affiliate_order(uuid, text, text) from public, anon;
grant execute on function public.admin_review_affiliate_order(uuid, text, text) to authenticated;

-- 5) The admin's numbers per affiliate, from the real tables ----------------------------------------------------
drop function if exists public.admin_affiliate_stats();
create function public.admin_affiliate_stats()
returns table (
  affiliate_id uuid,
  clicks_30d integer,
  orders_count integer,
  conversion_pct numeric,
  earned_egp numeric,
  pending_egp numeric,
  balance_egp numeric,
  held_orders integer,
  flags text[]
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  with clicks as (
    select l.affiliate_id,
           count(*) filter (where not c.is_duplicate and not c.is_self) as real_clicks,
           count(*) filter (where c.is_duplicate and not c.is_self) as dup_clicks,
           count(*) filter (where not c.is_self) as all_clicks,
           count(*) filter (where not c.is_duplicate and not c.is_self and exists (
             select 1 from public.affiliate_commissions x where x.click_id = c.id and x.status <> 'cancelled'
           )) as converted
      from public.link_clicks c
      join public.affiliate_links l on l.id = c.link_id
     where c.clicked_at > now() - interval '30 days'
     group by l.affiliate_id
  ),
  top_ip as (
    select distinct on (l.affiliate_id) l.affiliate_id, count(*) as n
      from public.link_clicks c
      join public.affiliate_links l on l.id = c.link_id
     where c.clicked_at > now() - interval '30 days' and not c.is_self and c.ip_hash is not null
     group by l.affiliate_id, c.ip_hash
     order by l.affiliate_id, count(*) desc
  ),
  comm as (
    select c.affiliate_id,
           count(distinct c.order_id) filter (where c.status <> 'cancelled') as orders,
           count(distinct c.order_id) filter (where c.status <> 'cancelled' and c.created_at > now() - interval '30 days') as orders_30d,
           count(distinct c.order_id) filter (where c.review_status = 'held' and c.status in ('pending', 'confirmed')) as held,
           count(distinct c.order_id) filter (where c.review_status = 'rejected' and c.closed_at > now() - interval '90 days') as rejected
      from public.affiliate_commissions c
     group by c.affiliate_id
  )
  select a.id,
         coalesce(k.real_clicks, 0)::int,
         coalesce(m.orders, 0)::int,
         -- Share of the last 30 days' clicks that ended in an order.
         case when coalesce(k.real_clicks, 0) > 0
              then round(k.converted::numeric * 100 / k.real_clicks, 1) end,
         (b ->> 'earned')::numeric + (b ->> 'confirmed')::numeric,
         (b ->> 'pending')::numeric,
         (b ->> 'balance')::numeric,
         coalesce(m.held, 0)::int,
         array_remove(array[
           case when coalesce(m.held, 0) > 0
                then format('%s طلب مشبوه مستني مراجعة', m.held) end,
           case when coalesce(m.rejected, 0) > 0
                then format('%s طلب اتلغت عمولته بعد المراجعة في 90 يوم', m.rejected) end,
           case when coalesce(k.real_clicks, 0) >= 300
                 and coalesce(m.orders_30d, 0)::numeric / k.real_clicks < 0.005
                then format('ضغطات كتير بتحويل ضعيف (%s%%)',
                            round(coalesce(m.orders_30d, 0)::numeric * 100 / k.real_clicks, 1)) end,
           case when coalesce(k.all_clicks, 0) >= 100 and t.n::numeric / k.all_clicks >= 0.6
                then 'أغلب الضغطات جاية من نفس الشبكة' end,
           case when coalesce(k.all_clicks, 0) >= 100 and k.dup_clicks >= k.real_clicks
                then 'ضغطات متكررة كتير من نفس الأجهزة' end,
           case when a.payout_changed_at > now() - interval '72 hours'
                then 'غيّر حساب السحب من أقل من 3 أيام' end
         ], null)
    from public.affiliates a
    cross join lateral public.affiliate_balance(a.id) b
    left join clicks k on k.affiliate_id = a.id
    left join top_ip t on t.affiliate_id = a.id
    left join comm m on m.affiliate_id = a.id
   where a.auth_user_id is not null;
end;
$$;

revoke all on function public.admin_affiliate_stats() from public, anon;
grant execute on function public.admin_affiliate_stats() to authenticated;

-- 6) The affiliate sees that a commission is under review --------------------------------------------------------
create or replace function public.my_affiliate_commissions(p_limit integer default 50, p_before timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x order by x ->> 'createdAt' desc), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'id', c.id,
        'status', c.status,
        'orderCode', o.code,
        'productId', c.product_id,
        'productName', oi.product_name_ar,
        'imageUrl', public.product_cover(c.product_id),
        'options', oi.options_ar,
        'qty', c.qty,
        'returnedQty', c.returned_qty,
        'listPrice', oi.list_price_egp,
        'pct', c.affiliate_pct,
        'amount', public.commission_value(c),
        'originalAmount', c.amount_egp,
        'governorate', coalesce(g.name_ar, o.governorate),
        'channel', l.channel,
        'returnOpen', exists (
          select 1 from public.order_return_items ri
            join public.order_returns r on r.id = ri.return_id
           where ri.order_item_id = c.order_item_id and r.status in ('requested', 'approved')),
        'underReview', coalesce(c.review_status = 'held' and c.status in ('pending', 'confirmed'), false),
        'createdAt', c.created_at,
        'confirmedAt', c.confirmed_at,
        'availableAt', c.available_at,
        'closedAt', c.closed_at,
        'note', c.note
      ) as x
        from public.affiliate_commissions c
        join public.order_items oi on oi.id = c.order_item_id
        join public.orders o on o.id = c.order_id
        left join public.governorates g on g.id = o.governorate
        left join public.affiliate_links l on l.id = c.link_id
       where c.affiliate_id = public.require_affiliate_id()
         and (p_before is null or c.created_at < p_before)
       order by c.created_at desc
       limit least(greatest(coalesce(p_limit, 50), 1), 200)
    ) t;
$$;

revoke all on function public.my_affiliate_commissions(integer, timestamptz) from public, anon;
grant execute on function public.my_affiliate_commissions(integer, timestamptz) to authenticated;

-- 7) Product cost and the merchant's price stay private ---------------------------------------------------------
-- Visitors and customers read products through the API: they get every column except cost_egp and
-- seller_price_egp. A column added to products later is not readable by them until it is granted here.
revoke select on public.products from anon, authenticated;
grant select (
  id, slug, name_ar, name_en, brand, description_ar, category_id, owner_type, merchant_account_id, status,
  price_egp, compare_at_price_egp, stock, commission_rate, is_hidden, rejection_reason, rating, reviews_count,
  sold_count, tags, created_at, updated_at, created_by, updated_by, merchant_id, flash_deal_rank, trending_rank,
  search_growth_pct, fast_delivery, free_shipping, badge_ar, colors, sizes, default_size_index, specs,
  highlights_ar, submission_code, submitted_at, reviewed_at, is_paused, weight_kg, length_cm, width_cm,
  height_cm, shipping_type, discount_pct
) on public.products to anon, authenticated;

-- The admin reads them here.
create or replace function public.admin_product_costs(p_ids uuid[])
returns table (id uuid, cost_egp numeric, seller_price_egp numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select p.id, p.cost_egp, p.seller_price_egp
      from public.products p
     where p_ids is null or p.id = any (p_ids);
end;
$$;

revoke all on function public.admin_product_costs(uuid[]) from public, anon;
grant execute on function public.admin_product_costs(uuid[]) to authenticated;
