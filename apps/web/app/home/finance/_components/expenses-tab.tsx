'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { Plus, Undo2 } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { NativeSelect, NativeSelectOption } from '@kit/ui/native-select';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_AR,
  type ExpenseCategory,
  PAID_FROM_AR,
} from '../_lib/finance.constants';
import {
  recordExpenseAction,
  reverseExpenseAction,
} from '../_lib/server/finance.actions';
import type { ExpenseRow } from '../_lib/server/finance.loader';

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Today in Cairo, as yyyy-mm-dd. */
function cairoToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
  }).format(new Date());
}

const EMPTY = {
  category: 'servers' as ExpenseCategory,
  amount: '',
  paidFrom: 'instapay' as 'instapay' | 'wallet',
  spentOn: '',
  description: '',
  reference: '',
};

export function ExpensesTab({
  expenses,
  canEdit,
}: {
  expenses: ExpenseRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({ ...EMPTY, spentOn: cairoToday() });
  const [undo, setUndo] = useState<{ id: string; reason: string } | null>(null);

  const month = cairoToday().slice(0, 7);
  const thisMonth = expenses.filter(
    (e) => !e.reversed_at && e.spent_on.startsWith(month),
  );
  const byCategory = EXPENSE_CATEGORIES.map(
    (c) =>
      [
        c,
        thisMonth
          .filter((e) => e.category === c)
          .reduce((sum, e) => sum + e.amount_egp, 0),
      ] as const,
  ).filter(([, total]) => total > 0);
  const opexTotal = byCategory
    .filter(([c]) => c !== 'stock')
    .reduce((sum, [, t]) => sum + t, 0);

  const amount = Number(form.amount);
  const valid =
    amount > 0 &&
    Math.round(amount * 100) === amount * 100 &&
    form.description.trim().length >= 3 &&
    Boolean(form.spentOn);

  function save() {
    if (!valid) return;
    startTransition(async () => {
      try {
        const res = await recordExpenseAction({
          category: form.category,
          amount,
          paidFrom: form.paidFrom,
          spentOn: form.spentOn,
          description: form.description.trim(),
          reference: form.reference.trim() || undefined,
        });
        toast.success(`اتسجّل ${res.code} · قيد ${res.entry ?? ''}`);
        setForm({ ...EMPTY, spentOn: cairoToday() });
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'فشل التسجيل');
      }
    });
  }

  function reverse(e: ExpenseRow) {
    if (!undo || undo.id !== e.id) return;
    startTransition(async () => {
      try {
        const res = await reverseExpenseAction({
          expenseId: e.id,
          reason: undo.reason.trim(),
        });
        toast.success(`اتلغى ${res.code} بقيد عكسي ${res.entry ?? ''}`);
        setUndo(null);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'فشل الإلغاء');
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="by-note !my-0">
        أي فلوس بياعين بتدفعها من حساباتها تتسجّل هنا وتدخل الدفتر على طول. شراء
        بضاعة لمنتجات بياعين بيروح المخزون، ويبقى تكلفة لما المنتج يتسلّم للعميل.
        لو فيه غلط، الغي المصروف بسبب (بيتكتب قيد عكسي) وسجّليه تاني صح.
      </p>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        {canEdit ? (
          <div className="rounded-xl border border-[#E2E0EE] bg-white p-4">
            <h3 className="mb-3 text-[14px] font-extrabold">تسجيل مصروف</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ex-category">النوع</Label>
                <NativeSelect
                  id="ex-category"
                  className="w-full"
                  value={form.category}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      category: e.target.value as ExpenseCategory,
                    })
                  }
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <NativeSelectOption key={c} value={c}>
                      {EXPENSE_CATEGORY_AR[c]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ex-amount">المبلغ (EGP)</Label>
                <Input
                  id="ex-amount"
                  inputMode="decimal"
                  dir="ltr"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ex-from">اتدفع من</Label>
                <NativeSelect
                  id="ex-from"
                  className="w-full"
                  value={form.paidFrom}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      paidFrom: e.target.value as 'instapay' | 'wallet',
                    })
                  }
                >
                  <NativeSelectOption value="instapay">
                    {PAID_FROM_AR.instapay}
                  </NativeSelectOption>
                  <NativeSelectOption value="wallet">
                    {PAID_FROM_AR.wallet}
                  </NativeSelectOption>
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ex-date">يخص يوم</Label>
                <Input
                  id="ex-date"
                  type="date"
                  dir="ltr"
                  max={cairoToday()}
                  value={form.spentOn}
                  onChange={(e) =>
                    setForm({ ...form, spentOn: e.target.value })
                  }
                />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="ex-desc">الوصف</Label>
                <Input
                  id="ex-desc"
                  maxLength={300}
                  placeholder="مثلاً: مرتب نوفمبر · المحاسبة"
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="ex-ref">رقم العملية (اختياري)</Label>
                <Input
                  id="ex-ref"
                  dir="ltr"
                  maxLength={80}
                  value={form.reference}
                  onChange={(e) =>
                    setForm({ ...form, reference: e.target.value })
                  }
                />
              </div>
            </div>
            <Button
              className="mt-3 h-9 rounded-lg font-bold"
              disabled={pending || !valid}
              onClick={save}
            >
              <Plus className="size-4" />
              سجّلي
            </Button>
          </div>
        ) : (
          <div className="text-muted-foreground rounded-xl border border-dashed border-[#E2E0EE] p-6 text-sm">
            تسجيل المصاريف للمالية وسوبر أدمن بس. مسموحلك تشوفي بس.
          </div>
        )}

        <div className="rounded-xl border border-[#E2E0EE] bg-white p-4">
          <div className="text-muted-foreground text-[12px] font-semibold">
            مصاريف الشهر ده
          </div>
          <div
            className="num mt-1 text-[22px] font-extrabold text-[#B3261E]"
            data-numeric
          >
            {money(opexTotal)}
          </div>
          <div className="text-muted-foreground text-[11.5px]">
            من غير شراء البضاعة
          </div>
          {byCategory.length > 0 ? (
            <div className="mt-3 space-y-1 border-t border-dashed border-[#E2E0EE] pt-2">
              {byCategory.map(([c, total]) => (
                <div
                  key={c}
                  className="flex items-center justify-between gap-2 text-[12.5px]"
                >
                  <span>{EXPENSE_CATEGORY_AR[c]}</span>
                  <span className="num font-semibold" data-numeric>
                    {money(total)}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {expenses.length === 0 ? (
        <div className="text-muted-foreground rounded-xl border border-dashed border-[#E2E0EE] p-8 text-center text-sm">
          لسه مفيش مصاريف متسجّلة.
        </div>
      ) : (
        <div className="border-border overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="bg-[#F8F7FC] hover:bg-[#F8F7FC]">
                <TableHead className="text-right font-bold">المصروف</TableHead>
                <TableHead className="text-right font-bold">النوع</TableHead>
                <TableHead className="text-right font-bold">المبلغ</TableHead>
                <TableHead className="text-right font-bold">من</TableHead>
                <TableHead className="text-right font-bold">سجّلته</TableHead>
                <TableHead className="text-right font-bold" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.map((e) => (
                <TableRow
                  key={e.id}
                  className={e.reversed_at ? 'opacity-60' : undefined}
                >
                  <TableCell>
                    <div className="text-[13px] font-semibold">
                      {e.description}
                    </div>
                    <div
                      className="text-muted-foreground num text-[11px]"
                      data-numeric
                    >
                      {e.code} ·{' '}
                      {new Date(e.spent_on).toLocaleDateString('ar-EG')}
                      {e.entry_code ? ` · ${e.entry_code}` : ''}
                      {e.reference ? (
                        <>
                          {' '}
                          · <bdi>{e.reference}</bdi>
                        </>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-[12.5px]">
                    {EXPENSE_CATEGORY_AR[e.category as ExpenseCategory] ??
                      e.category}
                  </TableCell>
                  <TableCell
                    className={`font-bold ${e.reversed_at ? 'line-through' : ''}`}
                    data-numeric
                  >
                    {money(e.amount_egp)}
                  </TableCell>
                  <TableCell className="text-[12.5px]">
                    {PAID_FROM_AR[e.paid_from] ?? e.paid_from}
                  </TableCell>
                  <TableCell className="text-[12px]">
                    {e.created_by_name ?? '—'}
                  </TableCell>
                  <TableCell>
                    {e.reversed_at ? (
                      <div className="max-w-[240px]">
                        <span className="by-st red">اتلغى</span>
                        <div className="text-muted-foreground mt-1 text-[11px]">
                          {e.reverse_reason}
                          {e.reversal_code ? ` · ${e.reversal_code}` : ''}
                          {e.reversed_by_name ? ` · ${e.reversed_by_name}` : ''}
                        </div>
                      </div>
                    ) : !canEdit ? null : undo?.id === e.id ? (
                      <div className="flex min-w-[240px] flex-col gap-1.5">
                        <Input
                          autoFocus
                          className="h-8 text-[12.5px]"
                          placeholder="سبب الإلغاء"
                          maxLength={300}
                          value={undo.reason}
                          onChange={(ev) =>
                            setUndo({ ...undo, reason: ev.target.value })
                          }
                          onKeyDown={(ev) => {
                            if (ev.key === 'Enter') reverse(e);
                          }}
                        />
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 rounded-lg border-[#F3A9A3] text-[12px] font-bold text-[#B3261E]"
                            disabled={pending || undo.reason.trim().length < 5}
                            onClick={() => reverse(e)}
                          >
                            الغيه بقيد عكسي
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 rounded-lg text-[12px]"
                            disabled={pending}
                            onClick={() => setUndo(null)}
                          >
                            رجوع
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 rounded-lg text-[12px]"
                        disabled={pending}
                        onClick={() => setUndo({ id: e.id, reason: '' })}
                      >
                        <Undo2 className="size-3.5" />
                        الغي
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
