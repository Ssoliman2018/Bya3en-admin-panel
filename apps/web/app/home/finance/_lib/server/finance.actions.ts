'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

import pathsConfig from '~/config/paths.config';

import { EXPENSE_CATEGORIES } from '../finance.constants';

const SETTLEMENT_ERRORS: Record<string, string> = {
  not_allowed: 'مش مسموحلك بالخطوة دي',
  reference_required: 'اكتبي رقم التحويل (3 لـ 60 حرف)',
  docs_overdue:
    'مستندات التاجر ناقصة والمهلة خلصت، التسوية متوقفة لحد ما يكمّلها',
  no_payout_account: 'التاجر لسه ما ضافش حساب استلام التسويات',
  already_paid: 'التسوية دي اتحوّلت قبل كده',
  settlement_not_found: 'التسوية مش موجودة أو من بيانات النموذج القديمة',
  settlement_mismatch: 'مبلغ التسوية مش مطابق للدفتر، كلّمي المبرمج',
};

function settlementError(error: { message: string; details?: string | null }) {
  if (error.message === 'older_first') {
    return `حوّلي الأقدم الأول: ${error.details ?? ''}`.trim();
  }
  return SETTLEMENT_ERRORS[error.message] ?? error.message;
}

/** Super Admin only: records the transfer and posts it to the ledger (oldest first). */
export const paySettlementAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: result, error } = await client.rpc(
      'pay_merchant_settlement',
      {
        p_settlement: data.settlementId,
        p_reference: data.reference,
      },
    );
    if (error) throw new Error(settlementError(error));
    revalidatePath(pathsConfig.app.finance);
    return result as { code: string; entry: string };
  },
  {
    schema: z.object({
      settlementId: z.string().uuid(),
      reference: z.string().trim().min(3, 'اكتبي رقم التحويل').max(60),
    }),
  },
);

/** Finance edit or Super Admin: bundle what is ready now (the weekly job does the same every Saturday). */
export const prepareSettlementsAction = enhanceAction(
  async () => {
    const client = getSupabaseServerClient();
    const { data: result, error } = await client.rpc(
      'prepare_merchant_settlements',
    );
    if (error) throw new Error(settlementError(error));
    revalidatePath(pathsConfig.app.finance);
    return result as { created: number; held: number; total: number };
  },
  { schema: z.object({}) },
);

const EXPENSE_ERRORS: Record<string, string> = {
  forbidden: 'تسجيل المصاريف للمالية وسوبر أدمن بس',
  invalid_category: 'اختاري نوع المصروف',
  invalid_amount: 'المبلغ لازم يكون أكبر من صفر، وبقرشين بالكتير',
  invalid_account: 'اختاري اتدفع من أنهي حساب',
  invalid_date: 'التاريخ لازم يكون النهارده أو قبل كده، في آخر سنة',
  description_required: 'اكتبي وصف المصروف (3 حروف على الأقل)',
  reference_too_long: 'رقم العملية طويل أوي',
  reason_required: 'اكتبي سبب الإلغاء (5 حروف على الأقل)',
  already_reversed: 'المصروف ده اتلغى قبل كده',
  expense_not_found: 'المصروف مش موجود',
  month_closed:
    'الشهر ده اتقفل. سجّليه بتاريخ في الشهر المفتوح، أو السوبر أدمن يفتح الشهر تاني',
};

export const recordExpenseAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: result, error } = await client.rpc('admin_record_expense', {
      p_category: data.category,
      p_amount: data.amount,
      p_paid_from: data.paidFrom,
      p_spent_on: data.spentOn,
      p_description: data.description,
      p_reference: data.reference ?? '',
    });
    if (error) throw new Error(EXPENSE_ERRORS[error.message] ?? error.message);
    revalidatePath(pathsConfig.app.finance);
    return result as { code: string; entry: string | null };
  },
  {
    schema: z.object({
      category: z.enum(EXPENSE_CATEGORIES),
      amount: z.number().positive().max(10_000_000),
      paidFrom: z.enum(['instapay', 'wallet']),
      spentOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      description: z.string().trim().min(3).max(300),
      reference: z.string().trim().max(80).optional(),
    }),
  },
);

/** A reversing entry; the expense stays listed as cancelled. */
export const reverseExpenseAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: result, error } = await client.rpc('admin_reverse_expense', {
      p_expense: data.expenseId,
      p_reason: data.reason,
    });
    if (error) throw new Error(EXPENSE_ERRORS[error.message] ?? error.message);
    revalidatePath(pathsConfig.app.finance);
    return result as { code: string; entry: string | null };
  },
  {
    schema: z.object({
      expenseId: z.string().uuid(),
      reason: z.string().trim().min(5).max(300),
    }),
  },
);

const RECON_ERRORS: Record<string, string> = {
  forbidden: 'المطابقة للمالية وسوبر أدمن بس',
  invalid_account: 'اختاري الحساب',
  empty_statement: 'الملف مفيهوش سطور تتقري',
  too_many_lines: 'الملف أكبر من 2000 سطر، قسّميه على أكتر من ملف',
  invalid_date: 'فيه سطر تاريخه مش مظبوط',
  invalid_amount: 'فيه سطر مبلغه مش مظبوط',
  statement_not_found: 'الكشف مش موجود',
  line_not_found: 'السطر مش موجود',
  already_matched: 'السطر ده اتطابق قبل كده',
  entry_not_on_account: 'القيد ده مش على نفس الحساب',
  amount_mismatch: 'المبلغ مش زي مبلغ القيد',
  entry_already_matched: 'القيد ده اتطابق مع سطر تاني',
  not_matched: 'السطر ده مش متطابق',
  note_required: 'اكتبي الشرح (5 حروف على الأقل)',
  line_not_open: 'السطر ده مش مفتوح',
  not_money_out: 'ده فلوس داخلة، مش مصروف',
  ...EXPENSE_ERRORS,
  month_closed:
    'الشهر ده اتقفل، ومطابقته مش بتتغيّر إلا لو السوبر أدمن فتحه تاني',
};

function reconError(error: { message: string; details?: string | null }) {
  const text = RECON_ERRORS[error.message] ?? error.message;
  return error.details && /^\d+$/.test(error.details)
    ? `${text} (سطر ${error.details})`
    : text;
}

const account = z.enum(['instapay', 'wallet']);

export const importStatementAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: result, error } = await client.rpc('admin_import_statement', {
      p_account: data.account,
      p_file_name: data.fileName,
      p_mapping: data.mapping,
      p_lines: data.lines,
    });
    if (error) throw new Error(reconError(error));
    revalidatePath(pathsConfig.app.finance);
    return result as {
      code: string;
      added: number;
      skipped: number;
      matched: number;
    };
  },
  {
    schema: z.object({
      account,
      fileName: z.string().trim().min(1).max(200),
      mapping: z.object({
        date: z.string().max(120),
        dateOrder: z.enum(['dmy', 'mdy', 'ymd']),
        amount: z.string().max(120).optional(),
        credit: z.string().max(120).optional(),
        debit: z.string().max(120).optional(),
        reference: z.string().max(120).optional(),
        description: z.string().max(120).optional(),
      }),
      lines: z
        .array(
          z.object({
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            amount: z.number().refine((n) => n !== 0),
            reference: z.string().max(120),
            description: z.string().max(300),
            raw: z.object({ row: z.string().max(200) }),
          }),
        )
        .min(1)
        .max(2000),
    }),
  },
);

export const deleteStatementAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('admin_delete_statement', {
      p_statement: data.statementId,
    });
    if (error) throw new Error(reconError(error));
    revalidatePath(pathsConfig.app.finance);
    return { success: true };
  },
  { schema: z.object({ statementId: z.string().uuid() }) },
);

export const rematchAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: matched, error } = await client.rpc('admin_recon_rematch', {
      p_account: data.account,
    });
    if (error) throw new Error(reconError(error));
    revalidatePath(pathsConfig.app.finance);
    return { matched: Number(matched ?? 0) };
  },
  { schema: z.object({ account }) },
);

export const reconMatchAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('admin_recon_match', {
      p_line: data.lineId,
      p_entry: data.entryId,
    });
    if (error) throw new Error(reconError(error));
    revalidatePath(pathsConfig.app.finance);
    return { success: true };
  },
  {
    schema: z.object({ lineId: z.string().uuid(), entryId: z.string().uuid() }),
  },
);

export const reconUnmatchAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('admin_recon_unmatch', {
      p_line: data.lineId,
    });
    if (error) throw new Error(reconError(error));
    revalidatePath(pathsConfig.app.finance);
    return { success: true };
  },
  { schema: z.object({ lineId: z.string().uuid() }) },
);

/** An empty note removes the explanation. */
export const explainLineAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('admin_recon_explain_line', {
      p_line: data.lineId,
      p_note: data.note,
    });
    if (error) throw new Error(reconError(error));
    revalidatePath(pathsConfig.app.finance);
    return { success: true };
  },
  {
    schema: z.object({
      lineId: z.string().uuid(),
      note: z.string().trim().max(300),
    }),
  },
);

export const explainEntryAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('admin_recon_explain_entry', {
      p_entry: data.entryId,
      p_account: data.account,
      p_note: data.note,
    });
    if (error) throw new Error(reconError(error));
    revalidatePath(pathsConfig.app.finance);
    return { success: true };
  },
  {
    schema: z.object({
      entryId: z.string().uuid(),
      account,
      note: z.string().trim().max(300),
    }),
  },
);

export const lineToExpenseAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: result, error } = await client.rpc(
      'admin_recon_line_to_expense',
      {
        p_line: data.lineId,
        p_category: data.category,
        p_description: data.description,
      },
    );
    if (error) throw new Error(reconError(error));
    revalidatePath(pathsConfig.app.finance);
    return result as { code: string; entry: string | null };
  },
  {
    schema: z.object({
      lineId: z.string().uuid(),
      category: z.enum(EXPENSE_CATEGORIES),
      description: z.string().trim().min(3).max(300),
    }),
  },
);

const CLOSE_ERRORS: Record<string, string> = {
  forbidden: 'قفل الشهر للمالية وسوبر أدمن بس، وفتحه تاني للسوبر أدمن بس',
  invalid_month: 'اختاري الشهر',
  note_too_long: 'الملاحظة طويلة أوي',
  already_closed: 'الشهر ده مقفول خلاص',
  checklist_open: 'لسه فيه بنود في قائمة المراجعة ما خلصتش',
  reason_required: 'اكتبي سبب فتح الشهر (10 حروف على الأقل)',
  not_closed: 'الشهر ده مش مقفول',
  later_month_closed:
    'افتحي الشهر اللي بعده الأول. الشهور بتتفتح من الأحدث للأقدم',
};

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/);

export const closeMonthAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('admin_close_month', {
      p_month: data.month,
      p_note: data.note || undefined,
    });
    if (error) throw new Error(CLOSE_ERRORS[error.message] ?? error.message);
    revalidatePath(pathsConfig.app.finance);
    return { month: data.month };
  },
  { schema: z.object({ month, note: z.string().trim().max(500).optional() }) },
);

export const reopenMonthAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('admin_reopen_month', {
      p_month: data.month,
      p_reason: data.reason,
    });
    if (error) throw new Error(CLOSE_ERRORS[error.message] ?? error.message);
    revalidatePath(pathsConfig.app.finance);
    return { month: data.month };
  },
  { schema: z.object({ month, reason: z.string().trim().min(10).max(500) }) },
);
