'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

import pathsConfig from '~/config/paths.config';

/*
 * Every change goes through a database function (confirm_order_payment,
 * reject_order_payment, advance_order, admin_cancel_order, and the return
 * functions approve/reject/receive/refund_return, refund_cancelled_order). The functions
 * check the employee's role and the order's state; these actions only pass
 * the input along and turn the error codes into Arabic.
 */

const ERRORS_AR: Record<string, string> = {
  not_allowed: 'دورك ما يسمحش بالإجراء ده',
  invalid_reference: 'رقم العملية لازم يكون من 6 لـ 40 حرف أو رقم',
  order_not_found: 'الطلب مش موجود',
  payment_not_awaited: 'الطلب ده مش مستني دفع',
  payment_not_submitted: 'العميل لسه ما بعتش رقم عملية',
  reference_mismatch: 'رقم العملية مش زي اللي العميل بعته',
  reference_used: 'رقم العملية ده متسجّل على طلب تاني',
  amount_mismatch: 'المبلغ اللي وصل مش قد إجمالي الطلب',
  stock_gone:
    'الدفع وصل بعد المهلة والمنتج خلص من المخزون. الطلب محتاج رد فلوس',
  reason_required: 'اكتبي السبب (من 3 لـ 300 حرف)',
  bad_transition: 'الطلب ما ينفعش يروح للمرحلة دي دلوقتي',
  not_paid: 'الطلب لسه ما اتدفعش',
  tracking_required: 'اكتبي شركة الشحن ورقم البوليصة',
  tracking_too_long: 'شركة الشحن أو رقم البوليصة أطول من 60 حرف',
  cannot_cancel: 'الطلب ده ما ينفعش يتلغي بعد ما اتشحن',
  return_not_found: 'طلب المرتجع مش موجود',
  bad_return_step: 'المرتجع ما ينفعش يروح للخطوة دي دلوقتي',
  restock_required: 'حدّدي المنتج هيرجع المخزن ولا لأ',
  refund_not_due: 'الطلب ده مش مستحق رد فلوس',
  ledger_unbalanced:
    'القيد المالي للطلب ده مش متوازن، فالإجراء ما اتنفذش. بلّغي الدعم الفني',
  ledger_negative_line:
    'القيد المالي للطلب ده فيه مبلغ بالسالب، فالإجراء ما اتنفذش. بلّغي الدعم الفني',
};

function fail(
  error: { message: string },
  overrides: Record<string, string> = {},
): never {
  throw new Error(
    overrides[error.message] ?? ERRORS_AR[error.message] ?? error.message,
  );
}

const REFUND_ERRORS: Record<string, string> = {
  amount_mismatch: 'المبلغ لازم يكون قد مبلغ الرد بالظبط',
  reference_used: 'رقم العملية ده متسجّل على رد فلوس تاني',
};

function refresh() {
  revalidatePath(pathsConfig.app.orders);
  revalidatePath(pathsConfig.app.home);
}

const orderId = z.string().uuid();
const reason = z
  .string()
  .trim()
  .min(3, ERRORS_AR.reason_required)
  .max(300, ERRORS_AR.reason_required);

export const confirmPaymentAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('confirm_order_payment', {
      p_order_id: data.orderId,
      p_reference: data.reference,
      p_amount: data.amount,
    });

    if (error) fail(error);
    refresh();
    return { success: true };
  },
  {
    schema: z.object({
      orderId,
      reference: z.string().trim().min(1, ERRORS_AR.invalid_reference),
      amount: z.coerce.number().positive(ERRORS_AR.amount_mismatch),
    }),
  },
);

export const rejectPaymentAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('reject_order_payment', {
      p_order_id: data.orderId,
      p_reason: data.reason,
    });

    if (error) fail(error);
    refresh();
    return { success: true };
  },
  { schema: z.object({ orderId, reason }) },
);

export const advanceOrderAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('advance_order', {
      p_order_id: data.orderId,
      p_to: data.to,
      p_courier: data.courier ?? undefined,
      p_tracking: data.tracking ?? undefined,
    });

    if (error) fail(error);
    refresh();
    return { success: true };
  },
  {
    schema: z.object({
      orderId,
      to: z.enum(['processing', 'shipped', 'delivered']),
      courier: z.string().trim().max(60).optional(),
      tracking: z.string().trim().max(60).optional(),
    }),
  },
);

export const cancelOrderAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('admin_cancel_order', {
      p_order_id: data.orderId,
      p_reason: data.reason,
    });

    if (error) fail(error);
    refresh();
    return { success: true };
  },
  { schema: z.object({ orderId, reason }) },
);

const returnId = z.string().uuid();
const refundSchema = {
  reference: z.string().trim().min(1, ERRORS_AR.invalid_reference),
  amount: z.coerce.number().nonnegative(ERRORS_AR.amount_mismatch),
};

export const approveReturnAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('approve_return', {
      p_return_id: data.returnId,
      p_courier: data.courier ?? '',
      p_tracking: data.tracking ?? '',
    });

    if (error) fail(error);
    refresh();
    return { success: true };
  },
  {
    schema: z.object({
      returnId,
      courier: z
        .string()
        .trim()
        .max(60, ERRORS_AR.tracking_too_long)
        .optional(),
      tracking: z
        .string()
        .trim()
        .max(60, ERRORS_AR.tracking_too_long)
        .optional(),
    }),
  },
);

export const rejectReturnAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('reject_return', {
      p_return_id: data.returnId,
      p_reason: data.reason,
    });

    if (error) fail(error);
    refresh();
    return { success: true };
  },
  { schema: z.object({ returnId, reason }) },
);

export const receiveReturnAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('receive_return', {
      p_return_id: data.returnId,
      p_restock: data.restock,
    });

    if (error) fail(error);
    refresh();
    return { success: true };
  },
  { schema: z.object({ returnId, restock: z.boolean() }) },
);

export const refundReturnAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('refund_return', {
      p_return_id: data.returnId,
      p_reference: data.reference,
      p_amount: data.amount,
    });

    if (error) fail(error, REFUND_ERRORS);
    refresh();
    return { success: true };
  },
  { schema: z.object({ returnId, ...refundSchema }) },
);

export const refundCancelledOrderAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('refund_cancelled_order', {
      p_order_id: data.orderId,
      p_reference: data.reference,
      p_amount: data.amount,
    });

    if (error) fail(error, REFUND_ERRORS);
    refresh();
    return { success: true };
  },
  { schema: z.object({ orderId, ...refundSchema }) },
);
