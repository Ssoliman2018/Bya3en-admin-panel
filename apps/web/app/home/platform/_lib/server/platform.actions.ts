'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

import pathsConfig from '~/config/paths.config';

const NOT_ALLOWED = 'تعديل الإعدادات للـ Super Admin بس';

const int = (min: number, max: number, label: string) =>
  z.coerce
    .number()
    .int(`${label} لازم يكون رقم صحيح`)
    .min(min, `${label} لازم يكون ${min} أو أكتر`)
    .max(max, `${label} لازم يكون ${max} أو أقل`);

const SettingsSchema = z.object({
  serviceFeePct: z.coerce
    .number()
    .min(0, 'رسوم الخدمة ما تقلّش عن صفر')
    .max(5, 'رسوم الخدمة لحد 5%'),
  paymentHoldHours: int(1, 48, 'مدة حجز المخزون'),
  manualPaymentConfirmOrders: int(0, 100000, 'عدد الطلبات بتأكيد يدوي'),
  returnWindowDays: int(1, 60, 'مدة الإرجاع'),
  returnShippingFeeEgp: z.coerce
    .number()
    .min(0, 'شحن المرتجع ما يقلّش عن صفر')
    .max(1000, 'شحن المرتجع لحد 1000 جنيه'),
  commissionReleaseExtraDays: int(0, 60, 'الأيام الإضافية للعمولة'),
  merchantDocsGraceDays: int(1, 180, 'مهلة مستندات التاجر'),
  merchantFreeTrialCount: int(0, 100000, 'عدد التجار المجانيين'),
  merchantFreeTrialMonths: int(0, 24, 'شهور الفترة المجانية'),
  volumetricDivisor: int(1000, 10000, 'قاسم الوزن الحجمي'),
  maxUnpaidOrders: int(1, 10, 'الطلبات المستنية دفع'),
});

export const savePlatformSettingsAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();

    const { data: rows, error } = await client
      .from('platform_settings' as never)
      .update({
        service_fee_pct: data.serviceFeePct,
        payment_hold_hours: data.paymentHoldHours,
        manual_payment_confirm_orders: data.manualPaymentConfirmOrders,
        return_window_days: data.returnWindowDays,
        return_shipping_fee_egp: data.returnShippingFeeEgp,
        commission_release_extra_days: data.commissionReleaseExtraDays,
        merchant_docs_grace_days: data.merchantDocsGraceDays,
        merchant_free_trial_count: data.merchantFreeTrialCount,
        merchant_free_trial_months: data.merchantFreeTrialMonths,
        volumetric_divisor: data.volumetricDivisor,
        max_unpaid_orders: data.maxUnpaidOrders,
        updated_at: new Date().toISOString(),
      } as never)
      .eq('id', 'default')
      .select('id');

    if (error) throw new Error(error.message);
    // RLS hides the row from non-super admins, so nothing gets updated.
    if (!rows || (rows as unknown[]).length === 0) throw new Error(NOT_ALLOWED);

    revalidatePath(pathsConfig.app.platform);
    revalidatePath(pathsConfig.app.commissions);
    return { success: true };
  },
  { schema: SettingsSchema },
);

const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const PaymentAccountsSchema = z.object({
  instapayAddress: z.preprocess(
    emptyToNull,
    z
      .string()
      .trim()
      .min(3, 'عنوان إنستاباي من 3 لـ 80 حرف')
      .max(80, 'عنوان إنستاباي من 3 لـ 80 حرف')
      .nullable(),
  ),
  walletNumber: z.preprocess(
    (value) =>
      typeof value === 'string' ? emptyToNull(value.replace(/\s/g, '')) : value,
    z
      .string()
      .regex(/^01[0125][0-9]{8}$/, 'رقم المحفظة لازم يكون موبايل مصري 11 رقم')
      .nullable(),
  ),
});

export const savePaymentAccountsAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();

    const { data: rows, error } = await client
      .from('platform_settings' as never)
      .update({
        instapay_address: data.instapayAddress,
        wallet_number: data.walletNumber,
        updated_at: new Date().toISOString(),
      } as never)
      .eq('id', 'default')
      .select('id');

    if (error) throw new Error(error.message);
    if (!rows || (rows as unknown[]).length === 0) throw new Error(NOT_ALLOWED);

    revalidatePath(pathsConfig.app.platform);
    return { success: true };
  },
  { schema: PaymentAccountsSchema },
);

const optionalNumber = z.preprocess(
  (value) => (value === '' || value == null ? null : value),
  z.coerce.number().min(0, 'الرقم ما يقلّش عن صفر').nullable(),
);

const optionalDays = z.preprocess(
  (value) => (value === '' || value == null ? null : value),
  z.coerce
    .number()
    .int()
    .min(1, 'الأيام من 1 لـ 30')
    .max(30, 'الأيام من 1 لـ 30')
    .nullable(),
);

const GovernorateSchema = z
  .object({
    id: z.string().min(1),
    isOpen: z.boolean(),
    deliveryDaysMin: optionalDays,
    deliveryDaysMax: optionalDays,
    shippingBaseEgp: optionalNumber,
    shippingExtraKgEgp: optionalNumber,
    bulkySurchargeEgp: optionalNumber,
  })
  .refine(
    (g) =>
      g.deliveryDaysMin == null ||
      g.deliveryDaysMax == null ||
      g.deliveryDaysMin <= g.deliveryDaysMax,
    {
      message: 'أقل مدة توصيل لازم تكون أقل من أو قد أطول مدة',
      path: ['deliveryDaysMax'],
    },
  );

export const saveGovernorateAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();

    const { data: rows, error } = await client
      .from('governorates' as never)
      .update({
        is_open: data.isOpen,
        delivery_days_min: data.deliveryDaysMin,
        delivery_days_max: data.deliveryDaysMax,
        shipping_base_egp: data.shippingBaseEgp,
        shipping_extra_kg_egp: data.shippingExtraKgEgp,
        bulky_surcharge_egp: data.bulkySurchargeEgp,
        updated_at: new Date().toISOString(),
      } as never)
      .eq('id', data.id)
      .select('id');

    if (error) throw new Error(error.message);
    if (!rows || (rows as unknown[]).length === 0) throw new Error(NOT_ALLOWED);

    revalidatePath(pathsConfig.app.platform);
    return { success: true };
  },
  { schema: GovernorateSchema },
);
