import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import type { AffiliateFilter, AffiliateStatus } from '../affiliates.constants';

export type AffiliateRow = {
  id: string;
  code: string;
  name: string;
  phone_masked: string | null;
  governorate: string | null;
  status: AffiliateStatus;
  membership_tier: string;
  clicks_30d: number;
  orders_count: number;
  /** Share of clicks that became an order, %; null without clicks. */
  conversion_pct: number | null;
  earnings_egp: number;
  pending_egp: number;
  flags: string[];
  suspend_reason: string | null;
  is_live_demo: boolean;
  joined_at: string;
  /** Wallet ('vf') or InstaPay ('ip'); older demo rows may have none. */
  payout_method: string | null;
  /** Full account, for the finance team's transfer. */
  payout_account: string | null;
  /** Signed up with an app account (phase 3); demo rows are not. */
  has_account: boolean;
  /** Withdrawable now (accounts only). */
  balance_egp: number | null;
  /** Orders waiting for a fraud review (accounts only). */
  held_orders: number;
};

/** One order whose affiliate commission is held for review. */
export type HeldOrderRow = {
  order_id: string;
  order_code: string;
  order_status: string;
  total_egp: number;
  governorate: string | null;
  created_at: string;
  affiliate: { id: string; code: string; name: string };
  products: string[];
  commission_egp: number;
  reasons: string[];
};

export type WithdrawalRow = {
  id: string;
  code: string;
  affiliate_id: string;
  amount_egp: number;
  method: string;
  account_masked: string | null;
  status: string;
  risk_flag: boolean;
  rejection_reason: string | null;
  requested_at: string;
  paid_at: string | null;
  /** Asked from the app (real money); demo rows never touch the ledger. */
  from_app: boolean;
  /** Full account, for the transfer. */
  payout_account: string | null;
  reference: string | null;
  closed_by_name: string | null;
  affiliates: { code: string; name: string } | null;
};

type AffiliateStats = {
  affiliate_id: string;
  clicks_30d: number;
  orders_count: number;
  conversion_pct: number | null;
  earned_egp: number;
  pending_egp: number;
  balance_egp: number;
  held_orders: number;
  flags: string[];
};

// Accounts get their numbers from the real tables; demo rows keep the sample columns.
function normalizeAffiliate(
  row: Record<string, unknown>,
  stats: AffiliateStats | undefined,
): AffiliateRow {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    phone_masked: (row.phone_masked as string | null) ?? null,
    governorate: (row.governorate as string | null) ?? null,
    status: row.status as AffiliateStatus,
    membership_tier: String(row.membership_tier),
    clicks_30d: Number(stats ? stats.clicks_30d : row.clicks_30d),
    orders_count: Number(stats ? stats.orders_count : row.orders_count),
    conversion_pct: stats
      ? stats.conversion_pct == null
        ? null
        : Number(stats.conversion_pct)
      : Number(row.clicks_30d) > 0
        ? (Number(row.orders_count) / Number(row.clicks_30d)) * 100
        : null,
    earnings_egp: Number(stats ? stats.earned_egp : row.earnings_egp),
    pending_egp: Number(stats ? stats.pending_egp : row.pending_egp),
    flags: stats
      ? stats.flags
      : Array.isArray(row.flags)
        ? (row.flags as string[])
        : [],
    suspend_reason: (row.suspend_reason as string | null) ?? null,
    is_live_demo: Boolean(row.is_live_demo),
    joined_at: String(row.joined_at),
    payout_method: (row.payout_method as string | null) ?? null,
    payout_account: (row.payout_account as string | null) ?? null,
    has_account: row.auth_user_id != null,
    balance_egp: stats ? Number(stats.balance_egp) : null,
    held_orders: stats ? Number(stats.held_orders) : 0,
  };
}

function normalizeWithdrawal(row: Record<string, unknown>): WithdrawalRow {
  const affiliates = row.affiliates;

  return {
    id: String(row.id),
    code: String(row.code),
    affiliate_id: String(row.affiliate_id),
    amount_egp: Number(row.amount_egp),
    method: String(row.method),
    account_masked: (row.account_masked as string | null) ?? null,
    status: String(row.status),
    risk_flag: Boolean(row.risk_flag),
    rejection_reason: (row.rejection_reason as string | null) ?? null,
    requested_at: String(row.requested_at),
    paid_at: (row.paid_at as string | null) ?? null,
    from_app: Boolean(row.from_app),
    payout_account: (row.payout_account as string | null) ?? null,
    reference: (row.reference as string | null) ?? null,
    closed_by_name: (row.closed_by_name as string | null) ?? null,
    affiliates: Array.isArray(affiliates)
      ? ((affiliates[0] as WithdrawalRow['affiliates']) ?? null)
      : ((affiliates as WithdrawalRow['affiliates']) ?? null),
  };
}

export async function loadAffiliates() {
  const client = getSupabaseServerClient();

  const [affRes, statsRes] = await Promise.all([
    client
      .from('affiliates' as never)
      .select(
        'id, code, name, phone_masked, governorate, status, membership_tier, clicks_30d, orders_count, earnings_egp, pending_egp, flags, suspend_reason, is_live_demo, joined_at, payout_method, payout_account, auth_user_id',
      )
      .order('joined_at', { ascending: false }),
    client.rpc('admin_affiliate_stats'),
  ]);

  if (affRes.error) throw affRes.error;
  if (statsRes.error) throw statsRes.error;

  const stats = new Map(
    ((statsRes.data as AffiliateStats[] | null) ?? []).map((s) => [
      s.affiliate_id,
      s,
    ]),
  );

  return ((affRes.data as unknown as Record<string, unknown>[]) ?? []).map(
    (row) => normalizeAffiliate(row, stats.get(String(row.id))),
  );
}

export function filterAffiliates(
  rows: AffiliateRow[],
  filter: AffiliateFilter,
) {
  if (filter === 'pending' || filter === 'suspended') {
    return rows.filter((a) => a.status === filter);
  }
  if (filter === 'flagged') {
    return rows.filter((a) => a.flags.length > 0);
  }
  return rows;
}

export function countAffiliates(
  rows: AffiliateRow[],
  withdrawals: WithdrawalRow[],
  held: HeldOrderRow[],
) {
  return {
    all: rows.length,
    pending: rows.filter((a) => a.status === 'pending').length,
    flagged: rows.filter((a) => a.flags.length > 0).length,
    suspended: rows.filter((a) => a.status === 'suspended').length,
    review: held.length,
    wd: withdrawals.filter((w) => w.status === 'pending').length,
    active: rows.filter((a) => a.status === 'active').length,
  };
}

type HeldCommission = {
  order_id: string;
  amount_egp: number;
  qty: number;
  returned_qty: number;
  unit_commission_egp: number;
  risk_reasons: string[];
  affiliates: { id: string; code: string; name: string } | null;
  order_items: { product_name_ar: string; qty: number } | null;
  orders: {
    code: string;
    status: string;
    total_egp: number;
    governorate: string | null;
    created_at: string;
  } | null;
};

/** Orders whose affiliate commission waits for a fraud review, oldest first. */
export async function loadHeldOrders(): Promise<HeldOrderRow[]> {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('affiliate_commissions')
    .select(
      'order_id, amount_egp, qty, returned_qty, unit_commission_egp, risk_reasons, affiliates ( id, code, name ), order_items ( product_name_ar, qty ), orders ( code, status, total_egp, governorate, created_at )',
    )
    .eq('review_status', 'held')
    .in('status', ['pending', 'confirmed'])
    .order('created_at', { ascending: true });

  if (error) throw error;

  const byOrder = new Map<string, HeldOrderRow>();
  for (const c of (data as unknown as HeldCommission[]) ?? []) {
    if (!c.orders || !c.affiliates) continue;
    const row = byOrder.get(c.order_id) ?? {
      order_id: c.order_id,
      order_code: c.orders.code,
      order_status: c.orders.status,
      total_egp: Number(c.orders.total_egp),
      governorate: c.orders.governorate,
      created_at: c.orders.created_at,
      affiliate: c.affiliates,
      products: [],
      commission_egp: 0,
      reasons: [],
    };
    if (c.order_items) {
      row.products.push(
        c.order_items.qty > 1
          ? `${c.order_items.product_name_ar} × ${c.order_items.qty}`
          : c.order_items.product_name_ar,
      );
    }
    row.commission_egp +=
      Number(c.unit_commission_egp) * (c.qty - c.returned_qty);
    for (const r of c.risk_reasons ?? []) {
      if (!row.reasons.includes(r)) row.reasons.push(r);
    }
    byOrder.set(c.order_id, row);
  }
  return [...byOrder.values()];
}

export async function loadWithdrawals() {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('affiliate_withdrawals' as never)
    .select(
      'id, code, affiliate_id, amount_egp, method, account_masked, status, risk_flag, rejection_reason, requested_at, paid_at, from_app, payout_account, reference, closed_by_name, affiliates ( code, name )',
    )
    .order('requested_at', { ascending: false });

  if (error) {
    throw error;
  }

  return ((data as unknown as Record<string, unknown>[]) ?? []).map(
    normalizeWithdrawal,
  );
}

export async function loadWithdrawalPermissions() {
  const client = getSupabaseServerClient();
  const [superRes, financeRes, affiliatesRes] = await Promise.all([
    client.rpc('is_super_admin'),
    client.rpc('admin_section_access', { p_section: 'finance' }),
    client.rpc('admin_section_access', { p_section: 'affiliates' }),
  ]);
  const isSuper = superRes.data === true;
  return {
    canPay: isSuper,
    canReject: isSuper || financeRes.data === 'edit',
    /** Clear or reject a held commission. */
    canReview:
      isSuper || financeRes.data === 'edit' || affiliatesRes.data === 'edit',
  };
}

export type WithdrawalPermissions = Awaited<
  ReturnType<typeof loadWithdrawalPermissions>
>;

export type { AffiliateFilter };
