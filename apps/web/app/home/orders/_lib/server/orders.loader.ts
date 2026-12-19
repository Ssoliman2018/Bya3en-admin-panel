import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  OPEN_RETURN_STATUSES,
  ORDER_STATUSES,
  type OrderFilter,
  type OrderStatus,
  type PaymentStatus,
  type ReturnStatus,
} from '../orders.constants';

export type OrderItemRow = {
  id: string;
  product_id: string | null;
  merchant_id: string | null;
  product_name_ar: string;
  list_price_egp: number | null;
  unit_price_egp: number;
  qty: number;
  status: OrderStatus;
  charged_weight_kg: number | null;
  options_ar: string | null;
  merchants: { id: string; store_name: string } | null;
};

export type OrderEvent = {
  id: number;
  at: string;
  actor_name: string;
  actor_kind: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  note: string | null;
};

export type ReturnRow = {
  id: string;
  code: string;
  reason: string;
  details: string | null;
  status: ReturnStatus;
  items_egp: number;
  shipping_refund_egp: number;
  service_fee_refund_egp: number;
  return_fee_egp: number;
  refund_egp: number;
  refund_method: string;
  refund_to: string;
  pickup_courier: string | null;
  pickup_tracking: string | null;
  restocked: boolean | null;
  reject_reason: string | null;
  refund_reference: string | null;
  handled_by_name: string | null;
  refunded_by_name: string | null;
  requested_at: string;
  refunded_at: string | null;
  items: { order_item_id: string; qty: number; unit_price_egp: number }[];
};

export type ShippingAddress = {
  recipient_name?: string;
  phone?: string;
  governorate_ar?: string;
  area?: string;
  street?: string;
  building?: string;
  floor?: string | null;
  apartment?: string | null;
  landmark?: string | null;
};

export type OrderRow = {
  id: string;
  code: string;
  customer_name: string;
  governorate: string;
  payment_method: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_reference: string | null;
  payment_submitted_at: string | null;
  payment_due_at: string | null;
  payment_confirmed_at: string | null;
  payment_confirmed_by_name: string | null;
  payment_rejected_reason: string | null;
  affiliate_code: string | null;
  shipping_fee_egp: number;
  subtotal_egp: number;
  discount_egp: number;
  service_fee_egp: number;
  total_egp: number;
  charged_weight_kg: number | null;
  shipping_address: ShippingAddress | null;
  courier_name: string | null;
  tracking_number: string | null;
  cancel_reason: string | null;
  notes: string | null;
  created_at: string;
  confirmed_at: string | null;
  cancelled_at: string | null;
  delivered_at: string | null;
  refund_reference: string | null;
  refunded_at: string | null;
  refunded_by_name: string | null;
  order_items: OrderItemRow[];
  order_events: OrderEvent[];
  order_returns: ReturnRow[];
};

const num = (value: unknown) => Number(value ?? 0);
const numOrNull = (value: unknown) => (value == null ? null : Number(value));
const strOrNull = (value: unknown) => (value == null ? null : String(value));

function normalizeItem(row: Record<string, unknown>): OrderItemRow {
  const merchants = row.merchants;

  return {
    id: String(row.id),
    product_id: strOrNull(row.product_id),
    merchant_id: strOrNull(row.merchant_id),
    product_name_ar: String(row.product_name_ar),
    list_price_egp: numOrNull(row.list_price_egp),
    unit_price_egp: num(row.unit_price_egp),
    qty: num(row.qty),
    status: row.status as OrderStatus,
    charged_weight_kg: numOrNull(row.charged_weight_kg),
    options_ar: strOrNull(row.options_ar),
    merchants: Array.isArray(merchants)
      ? ((merchants[0] as OrderItemRow['merchants']) ?? null)
      : ((merchants as OrderItemRow['merchants']) ?? null),
  };
}

function normalizeReturn(row: Record<string, unknown>): ReturnRow {
  const items = Array.isArray(row.order_return_items)
    ? (row.order_return_items as Record<string, unknown>[])
    : [];

  return {
    id: String(row.id),
    code: String(row.code),
    reason: String(row.reason),
    details: strOrNull(row.details),
    status: row.status as ReturnStatus,
    items_egp: num(row.items_egp),
    shipping_refund_egp: num(row.shipping_refund_egp),
    service_fee_refund_egp: num(row.service_fee_refund_egp),
    return_fee_egp: num(row.return_fee_egp),
    refund_egp: num(row.refund_egp),
    refund_method: String(row.refund_method),
    refund_to: String(row.refund_to),
    pickup_courier: strOrNull(row.pickup_courier),
    pickup_tracking: strOrNull(row.pickup_tracking),
    restocked: row.restocked == null ? null : Boolean(row.restocked),
    reject_reason: strOrNull(row.reject_reason),
    refund_reference: strOrNull(row.refund_reference),
    handled_by_name: strOrNull(row.handled_by_name),
    refunded_by_name: strOrNull(row.refunded_by_name),
    requested_at: String(row.requested_at),
    refunded_at: strOrNull(row.refunded_at),
    items: items.map((i) => ({
      order_item_id: String(i.order_item_id),
      qty: num(i.qty),
      unit_price_egp: num(i.unit_price_egp),
    })),
  };
}

function normalizeOrder(row: Record<string, unknown>): OrderRow {
  const items = Array.isArray(row.order_items) ? row.order_items : [];
  const events = Array.isArray(row.order_events) ? row.order_events : [];
  const returns = Array.isArray(row.order_returns) ? row.order_returns : [];

  return {
    id: String(row.id),
    code: String(row.code),
    customer_name: String(row.customer_name),
    governorate: String(row.governorate),
    payment_method: String(row.payment_method),
    status: row.status as OrderStatus,
    payment_status: row.payment_status as PaymentStatus,
    payment_reference: strOrNull(row.payment_reference),
    payment_submitted_at: strOrNull(row.payment_submitted_at),
    payment_due_at: strOrNull(row.payment_due_at),
    payment_confirmed_at: strOrNull(row.payment_confirmed_at),
    payment_confirmed_by_name: strOrNull(row.payment_confirmed_by_name),
    payment_rejected_reason: strOrNull(row.payment_rejected_reason),
    affiliate_code: strOrNull(row.affiliate_code),
    shipping_fee_egp: num(row.shipping_fee_egp),
    subtotal_egp: num(row.subtotal_egp),
    discount_egp: num(row.discount_egp),
    service_fee_egp: num(row.service_fee_egp),
    total_egp: num(row.total_egp),
    charged_weight_kg: numOrNull(row.charged_weight_kg),
    shipping_address: (row.shipping_address as ShippingAddress | null) ?? null,
    courier_name: strOrNull(row.courier_name),
    tracking_number: strOrNull(row.tracking_number),
    cancel_reason: strOrNull(row.cancel_reason),
    notes: strOrNull(row.notes),
    created_at: String(row.created_at),
    confirmed_at: strOrNull(row.confirmed_at),
    cancelled_at: strOrNull(row.cancelled_at),
    delivered_at: strOrNull(row.delivered_at),
    refund_reference: strOrNull(row.refund_reference),
    refunded_at: strOrNull(row.refunded_at),
    refunded_by_name: strOrNull(row.refunded_by_name),
    order_returns: (returns as Record<string, unknown>[])
      .map(normalizeReturn)
      .sort((a, b) => a.requested_at.localeCompare(b.requested_at)),
    order_items: items.map((item) =>
      normalizeItem(item as Record<string, unknown>),
    ),
    order_events: (events as OrderEvent[])
      .map((e) => ({ ...e, id: Number(e.id) }))
      .sort((a, b) => a.id - b.id),
  };
}

const ORDER_SELECT = `
  id, code, customer_name, governorate, payment_method, status,
  payment_status, payment_reference, payment_submitted_at, payment_due_at,
  payment_confirmed_at, payment_confirmed_by_name, payment_rejected_reason,
  affiliate_code, shipping_fee_egp, subtotal_egp, discount_egp,
  service_fee_egp, total_egp, charged_weight_kg, shipping_address,
  courier_name, tracking_number, cancel_reason, notes,
  created_at, confirmed_at, cancelled_at, delivered_at,
  refund_reference, refunded_at, refunded_by_name,
  order_items (
    id, product_id, merchant_id, product_name_ar, list_price_egp,
    unit_price_egp, qty, status, charged_weight_kg, options_ar,
    merchants ( id, store_name )
  ),
  order_events ( id, at, actor_name, actor_kind, status, payment_status, note ),
  order_returns (
    id, code, reason, details, status, items_egp, shipping_refund_egp,
    service_fee_refund_egp, return_fee_egp, refund_egp, refund_method,
    refund_to, pickup_courier, pickup_tracking, restocked, reject_reason,
    refund_reference, handled_by_name, refunded_by_name, requested_at,
    refunded_at,
    order_return_items ( order_item_id, qty, unit_price_egp )
  )
`;

/** Order ids with a return in one of these steps. */
async function orderIdsWithReturns(statuses: ReturnStatus[]) {
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('order_returns')
    .select('order_id')
    .in('status', statuses);

  if (error) {
    throw error;
  }

  return [...new Set((data ?? []).map((r) => r.order_id))];
}

export async function loadOrders(filter: OrderFilter = 'all') {
  const client = getSupabaseServerClient();

  let query = client
    .from('orders')
    .select(ORDER_SELECT)
    .order('created_at', { ascending: false });

  if (filter === 'payment') {
    query = query.eq('payment_status', 'submitted');
  } else if (filter === 'returns') {
    const ids = await orderIdsWithReturns(OPEN_RETURN_STATUSES);
    if (ids.length === 0) return [];
    query = query.in('id', ids);
  } else if (filter === 'refunds') {
    const ids = await orderIdsWithReturns(['received']);
    query =
      ids.length > 0
        ? query.or(`payment_status.eq.refund_due,id.in.(${ids.join(',')})`)
        : query.eq('payment_status', 'refund_due');
  } else if (filter !== 'all') {
    query = query.eq('status', filter);
  }

  const { data, error } = await query;

  if (error) {
    throw error;
  }

  return ((data as unknown as Record<string, unknown>[]) ?? []).map(
    normalizeOrder,
  );
}

export async function loadOrder(orderId: string) {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('orders')
    .select(ORDER_SELECT)
    .eq('id', orderId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return normalizeOrder(data as unknown as Record<string, unknown>);
}

export async function loadOrderCounts() {
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('orders')
    .select('status, payment_status');

  if (error) {
    throw error;
  }

  const [openReturns, receivedReturns] = await Promise.all([
    orderIdsWithReturns(OPEN_RETURN_STATUSES),
    orderIdsWithReturns(['received']),
  ]);

  const rows = data ?? [];
  const counts: Record<OrderFilter, number> = {
    all: rows.length,
    payment: 0,
    returns: openReturns.length,
    refunds: receivedReturns.length,
    new: 0,
    confirmed: 0,
    processing: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
    returned: 0,
    refunded: 0,
  };

  for (const row of rows) {
    if (ORDER_STATUSES.includes(row.status)) {
      counts[row.status] += 1;
    }
    if (row.payment_status === 'submitted') {
      counts.payment += 1;
    }
    if (row.payment_status === 'refund_due') {
      counts.refunds += 1;
    }
  }

  return counts;
}

/** What the signed-in employee may do on this screen. */
export async function loadOrderAccess() {
  const client = getSupabaseServerClient();

  const [orders, finance] = await Promise.all([
    client.rpc('admin_section_access', { p_section: 'orders' }),
    client.rpc('admin_section_access', { p_section: 'finance' }),
  ]);

  const canEditOrders = orders.data === 'edit';

  return {
    canEditOrders,
    canConfirmPayment: canEditOrders || finance.data === 'edit',
  };
}

export type OrderAccess = Awaited<ReturnType<typeof loadOrderAccess>>;

export type { OrderFilter };
