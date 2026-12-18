import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

export type PlatformSettings = {
  service_fee_pct: number;
  payment_hold_hours: number;
  manual_payment_confirm_orders: number;
  return_window_days: number;
  return_shipping_fee_egp: number;
  commission_release_extra_days: number;
  merchant_docs_grace_days: number;
  merchant_free_trial_count: number;
  merchant_free_trial_months: number;
  volumetric_divisor: number;
  max_unpaid_orders: number;
  updated_at: string;
};

export type PaymentAccounts = {
  instapay_address: string;
  wallet_number: string;
};

export type Governorate = {
  id: string;
  name_ar: string;
  is_open: boolean;
  delivery_days_min: number | null;
  delivery_days_max: number | null;
  shipping_base_egp: number | null;
  shipping_extra_kg_egp: number | null;
  bulky_surcharge_egp: number | null;
};

function numOrNull(value: unknown) {
  return value == null ? null : Number(value);
}

export async function loadPlatformSettings() {
  const client = getSupabaseServerClient();

  const [settingsRes, govRes, superRes] = await Promise.all([
    client
      .from('platform_settings' as never)
      .select('*')
      .eq('id', 'default')
      .maybeSingle(),
    client
      .from('governorates' as never)
      .select('*')
      .order('sort_order'),
    client.rpc('is_super_admin' as never),
  ]);

  if (settingsRes.error) throw settingsRes.error;
  if (govRes.error) throw govRes.error;

  const s = (settingsRes.data ?? {}) as Record<string, unknown>;
  const settings: PlatformSettings = {
    service_fee_pct: Number(s.service_fee_pct ?? 0.5),
    payment_hold_hours: Number(s.payment_hold_hours ?? 2),
    manual_payment_confirm_orders: Number(
      s.manual_payment_confirm_orders ?? 50,
    ),
    return_window_days: Number(s.return_window_days ?? 14),
    return_shipping_fee_egp: Number(s.return_shipping_fee_egp ?? 50),
    commission_release_extra_days: Number(s.commission_release_extra_days ?? 7),
    merchant_docs_grace_days: Number(s.merchant_docs_grace_days ?? 30),
    merchant_free_trial_count: Number(s.merchant_free_trial_count ?? 50),
    merchant_free_trial_months: Number(s.merchant_free_trial_months ?? 3),
    volumetric_divisor: Number(s.volumetric_divisor ?? 5000),
    max_unpaid_orders: Number(s.max_unpaid_orders ?? 3),
    updated_at: String(s.updated_at ?? ''),
  };

  const payment: PaymentAccounts = {
    instapay_address: String(s.instapay_address ?? ''),
    wallet_number: String(s.wallet_number ?? ''),
  };

  const governorates: Governorate[] = (
    (govRes.data as unknown as Array<Record<string, unknown>>) ?? []
  ).map((g) => ({
    id: String(g.id),
    name_ar: String(g.name_ar),
    is_open: Boolean(g.is_open),
    delivery_days_min: numOrNull(g.delivery_days_min),
    delivery_days_max: numOrNull(g.delivery_days_max),
    shipping_base_egp: numOrNull(g.shipping_base_egp),
    shipping_extra_kg_egp: numOrNull(g.shipping_extra_kg_egp),
    bulky_surcharge_egp: numOrNull(g.bulky_surcharge_egp),
  }));

  return {
    settings,
    payment,
    governorates,
    canEdit: superRes.data === true,
  };
}
