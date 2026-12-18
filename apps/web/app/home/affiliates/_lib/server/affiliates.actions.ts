'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

import pathsConfig from '~/config/paths.config';

import { AFFILIATE_STATUSES } from '../affiliates.constants';

const UpdateAffiliateStatusSchema = z.object({
  affiliateId: z.string().uuid(),
  status: z.enum(AFFILIATE_STATUSES),
  suspendReason: z.string().optional(),
});

export const updateAffiliateStatusAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    const patch: Record<string, unknown> = {
      status: data.status,
      updated_at: new Date().toISOString(),
      reviewed_at: new Date().toISOString(),
      reviewed_by: user.id,
    };

    if (data.status === 'suspended') {
      patch.suspend_reason =
        data.suspendReason || 'موقوف بقرار الإدارة لمراجعة مؤشرات احتيال';
    } else if (data.status === 'active') {
      patch.suspend_reason = null;
    }

    const { error } = await client
      .from('affiliates' as never)
      .update(patch as never)
      .eq('id', data.affiliateId);

    if (error) {
      throw new Error(error.message);
    }

    revalidatePath(pathsConfig.app.affiliates);
    revalidatePath(pathsConfig.app.home);

    return { success: true };
  },
  {
    schema: UpdateAffiliateStatusSchema,
  },
);

const WITHDRAWAL_ERRORS: Record<string, string> = {
  not_allowed: 'مش مسموحلك بالخطوة دي',
  reference_required: 'اكتبي رقم التحويل (3 لـ 60 حرف)',
  reference_taken: 'رقم التحويل ده اتسجّل على سحب تاني قبل كده',
  reason_required: 'اكتبي سبب الرفض (5 حروف على الأقل)',
  withdrawal_not_found: 'الطلب ده اتقفل قبل كده',
  withdrawal_closed: 'الطلب ده اتقفل قبل كده',
  affiliate_not_active: 'البيّاع موقوف، ارفضي الطلب أو فعّليه الأول',
};

function withdrawalError(error: { message: string; details?: string | null }) {
  if (error.message === 'insufficient_balance') {
    return `رصيد البيّاع المتاح دلوقتي ${error.details ?? '0'} ج، أقل من المطلوب (غالباً بسبب مرتجع). ارفضي الطلب وخلّيه يطلب تاني.`;
  }
  return WITHDRAWAL_ERRORS[error.message] ?? error.message;
}

/** Super Admin only: records the transfer and posts it to the ledger. */
export const payWithdrawalAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: result, error } = await client.rpc(
      'pay_affiliate_withdrawal',
      { p_withdrawal: data.withdrawalId, p_reference: data.reference },
    );
    if (error) throw new Error(withdrawalError(error));
    revalidatePath(pathsConfig.app.affiliates);
    revalidatePath(pathsConfig.app.finance);
    revalidatePath(pathsConfig.app.home);
    return result as { code: string; entry: string | null };
  },
  {
    schema: z.object({
      withdrawalId: z.string().uuid(),
      reference: z.string().trim().min(3, 'اكتبي رقم التحويل').max(60),
    }),
  },
);

/** Super Admin or finance (edit): the amount goes back to the affiliate's balance. */
export const rejectWithdrawalAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('reject_affiliate_withdrawal', {
      p_withdrawal: data.withdrawalId,
      p_reason: data.reason,
    });
    if (error) throw new Error(withdrawalError(error));
    revalidatePath(pathsConfig.app.affiliates);
    revalidatePath(pathsConfig.app.home);
    return { success: true };
  },
  {
    schema: z.object({
      withdrawalId: z.string().uuid(),
      reason: z.string().trim().min(5, 'اكتبي سبب الرفض').max(300),
    }),
  },
);

const REVIEW_ERRORS: Record<string, string> = {
  forbidden: 'مش مسموحلك تراجعي عمولات البيّاعين',
  reason_required: 'اكتبي سبب الرفض (5 حروف على الأقل)',
  nothing_to_review: 'الطلب ده اتراجع قبل كده',
  order_not_found: 'الطلب مش موجود',
};

/** Clear a held commission (it follows the order as usual) or reject it (cancelled, and taken back if delivered). */
export const reviewAffiliateOrderAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: result, error } = await client.rpc(
      'admin_review_affiliate_order',
      {
        p_order_id: data.orderId,
        p_decision: data.decision,
        p_note: data.note ?? '',
      },
    );
    if (error) throw new Error(REVIEW_ERRORS[error.message] ?? error.message);
    revalidatePath(pathsConfig.app.affiliates);
    revalidatePath(pathsConfig.app.finance);
    return result as { count: number; decision: string; entry?: string | null };
  },
  {
    schema: z
      .object({
        orderId: z.string().uuid(),
        decision: z.enum(['clear', 'reject']),
        note: z.string().trim().max(300).optional(),
      })
      .refine((d) => d.decision === 'clear' || (d.note ?? '').length >= 5, {
        message: 'اكتبي سبب الرفض',
      }),
  },
);
