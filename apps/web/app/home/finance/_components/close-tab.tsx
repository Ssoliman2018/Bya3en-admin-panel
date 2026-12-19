'use client';

import { useState, useTransition } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import {
  CheckCircle2,
  Circle,
  Lock,
  LockOpen,
  Printer,
  XCircle,
} from 'lucide-react';
import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';
import { Textarea } from '@kit/ui/textarea';

import pathsConfig from '~/config/paths.config';

import { monthLabel } from '../_lib/pnl';
import {
  closeMonthAction,
  reopenMonthAction,
} from '../_lib/server/finance.actions';
import type { CloseCheck, MonthCloseData } from '../_lib/server/finance.loader';
import { MonthPicker } from './pnl-views';

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function when(iso: string) {
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

const finance = pathsConfig.app.finance;

/** What each checklist item means, what it says when it is not clear, and where to clear it. */
const CHECKS: Record<
  string,
  { label: string; open: (c: CloseCheck) => string; fix?: string }
> = {
  ended: {
    label: 'الشهر خلص',
    open: () => 'الشهر لسه ما خلصش. الشهر بيتقفل بعد ما يخلص.',
  },
  earlier_closed: {
    label: 'الشهور اللي قبله مقفولة',
    open: (c) => `فيه ${c.count} شهر قبله لسه مفتوح. اقفليهم بالترتيب.`,
  },
  statements: {
    label: 'كل حركة فلوس عليها كشف حساب مرفوع',
    open: (c) => `${c.count} حركة في أيام مالهاش كشف حساب. ارفعي الكشف.`,
    fix: `${finance}?tab=recon`,
  },
  recon: {
    label: 'مفيش فروقات مطابقة مفتوحة',
    open: (c) => `${c.count} فرق مفتوح من غير مطابقة ولا شرح.`,
    fix: `${finance}?tab=recon`,
  },
  payments: {
    label: 'مفيش دفع عملاء مستني مراجعة',
    open: (c) => `${c.count} طلب دفعه مستني مراجعة.`,
    fix: `${pathsConfig.app.orders}?status=payment`,
  },
  withdrawals: {
    label: 'مفيش سحوبات بيّاعين معلّقة',
    open: (c) => `${c.count} طلب سحب مستني موافقة.`,
    fix: `${pathsConfig.app.affiliates}?tab=wd`,
  },
  refunds_due: {
    label: 'فلوس لازم ترجع لعملاء',
    open: (c) =>
      `${c.count} طلب بـ ${money(c.amount ?? 0)} · بتتنقل للشهر الجاي`,
    fix: `${pathsConfig.app.orders}?status=refunds`,
  },
  settlements_due: {
    label: 'تسويات تجار مستحقة',
    open: (c) =>
      `${c.count} تسوية بـ ${money(c.amount ?? 0)} · بتتنقل للشهر الجاي`,
    fix: `${finance}?tab=settle`,
  },
};

export function Checklist({ items }: { items: CloseCheck[] }) {
  return (
    <ul className="divide-y divide-[#E2E0EE] rounded-lg border border-[#E2E0EE] bg-white">
      {items.map((c) => {
        const def = CHECKS[c.key];
        const label = def?.label ?? c.key;
        const Icon = c.ok ? CheckCircle2 : c.blocking ? XCircle : Circle;
        const color = c.ok
          ? 'text-[#0A6B37]'
          : c.blocking
            ? 'text-[#B3261E]'
            : 'text-[#9A5B00]';
        return (
          <li key={c.key} className="flex items-start gap-2 px-3 py-2">
            <Icon className={`mt-0.5 size-4 shrink-0 ${color}`} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold">
                {label}
                {!c.blocking ? (
                  <span className="text-muted-foreground mr-1 text-[11.5px] font-normal">
                    · للعلم، مش بيمنع القفل
                  </span>
                ) : null}
              </div>
              {!c.ok && def ? (
                <div className={`text-[12px] ${color}`}>
                  {def.open(c)}
                  {def.fix ? (
                    <Link
                      href={def.fix}
                      className="mr-1 font-semibold text-[#7A00FF] underline"
                      data-no-print
                    >
                      افتحي
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function CloseTab({
  data,
  months,
  canEdit,
  canReopen,
}: {
  data: MonthCloseData;
  months: string[];
  canEdit: boolean;
  canReopen: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState<string | null>(null);

  const { month, close, checklist, history } = data;
  const ready = checklist.every((c) => c.ok || !c.blocking);
  const ym = month.slice(0, 7);
  const latestClosed = history.find((h) => !h.reopened_at)?.month;

  const run = (fn: () => Promise<unknown>, done: string) =>
    startTransition(async () => {
      try {
        await fn();
        toast.success(done);
        setConfirming(false);
        setReason(null);
        setNote('');
        router.refresh();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'حصلت مشكلة');
      }
    });

  return (
    <div className="space-y-4">
      <MonthPicker
        months={months}
        month={month}
        href={(m) => `${finance}?tab=close&m=${m.slice(0, 7)}`}
      />

      {close ? (
        <div className="space-y-3 rounded-xl border border-[#E2E0EE] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="size-5 text-[#0A6B37]" />
              <div>
                <div className="text-[15px] font-extrabold">
                  {monthLabel(month)} مقفول
                </div>
                <div className="text-muted-foreground text-[12px]">
                  اتقفل {when(close.closed_at)}
                  {close.closed_by_name
                    ? ` · بواسطة ${close.closed_by_name}`
                    : ''}
                </div>
              </div>
            </div>
            <Link
              href={`${finance}/report?m=${ym}`}
              className="inline-flex items-center gap-1 rounded-lg bg-[#7A00FF] px-3 py-1.5 text-[12px] font-bold text-white"
            >
              <Printer className="size-3.5" />
              تقرير القفل للطباعة
            </Link>
          </div>
          {close.note ? (
            <p className="text-[13px]">ملاحظة: {close.note}</p>
          ) : null}
          <p className="by-note !my-0">
            مفيش قيد يتسجّل بتاريخ في الشهر ده، ومطابقته متقفلة. لو اتلغى حاجة
            منه، قيد الإلغاء بينزل في الشهر المفتوح.
          </p>
          <div className="text-[13px] font-bold">قائمة المراجعة وقت القفل</div>
          <Checklist items={close.checklist} />

          {canReopen && latestClosed === month ? (
            reason === null ? (
              <Button
                variant="outline"
                className="h-9 rounded-lg"
                onClick={() => setReason('')}
              >
                <LockOpen className="size-4" />
                افتحي الشهر تاني
              </Button>
            ) : (
              <div className="space-y-2 rounded-lg border border-[#F2C94C] bg-[#FFF8E6] p-3">
                <div className="text-[12.5px] font-semibold">
                  فتح الشهر بيسمح بتسجيل قيود بتاريخه تاني، وبيتسجّل في سجل
                  النشاط. اكتبي السبب:
                </div>
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={500}
                  placeholder="مثلاً: فاتورة سيرفر نوفمبر وصلت متأخر"
                />
                <div className="flex gap-2">
                  <Button
                    className="h-9 rounded-lg"
                    disabled={pending || reason.trim().length < 10}
                    onClick={() =>
                      run(
                        () =>
                          reopenMonthAction({ month, reason: reason.trim() }),
                        `${monthLabel(month)} اتفتح تاني`,
                      )
                    }
                  >
                    افتحيه
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-9 rounded-lg"
                    onClick={() => setReason(null)}
                  >
                    رجوع
                  </Button>
                </div>
              </div>
            )
          ) : null}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-[#E2E0EE] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[15px] font-extrabold">
              قفل {monthLabel(month)}
            </div>
            <Link
              href={`${finance}/report?m=${ym}`}
              className="text-[12.5px] font-semibold text-[#7A00FF]"
            >
              التقرير الشهري
            </Link>
          </div>
          <p className="by-note !my-0">
            بعد القفل مفيش قيد يتسجّل بتاريخ في الشهر ده، والمطابقة بتاعته
            بتتقفل. التصحيحات بتنزل في الشهر المفتوح. السوبر أدمن بس يقدر يفتحه
            تاني، بسبب مكتوب.
          </p>
          <Checklist items={checklist} />

          {canEdit ? (
            <div className="space-y-2">
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                placeholder="ملاحظة على القفل (اختياري)"
                disabled={!ready}
              />
              {confirming ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E2E0EE] bg-[#F8F7FC] p-2">
                  <span className="text-[12.5px] font-semibold">
                    متأكدة؟ بعد كده مفيش تسجيل بتاريخ {monthLabel(month)}.
                  </span>
                  <Button
                    className="h-8 rounded-lg"
                    disabled={pending}
                    onClick={() =>
                      run(
                        () =>
                          closeMonthAction({
                            month,
                            note: note.trim() || undefined,
                          }),
                        `${monthLabel(month)} اتقفل`,
                      )
                    }
                  >
                    أيوه، اقفليه
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-8 rounded-lg"
                    onClick={() => setConfirming(false)}
                  >
                    رجوع
                  </Button>
                </div>
              ) : (
                <Button
                  className="h-9 rounded-lg font-bold"
                  disabled={!ready || pending}
                  onClick={() => setConfirming(true)}
                >
                  <Lock className="size-4" />
                  اقفلي الشهر
                </Button>
              )}
              {!ready ? (
                <div className="text-muted-foreground text-[12px]">
                  الزرار بيشتغل لما البنود اللي بالأحمر تخلص.
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {history.length ? (
        <div className="space-y-2">
          <div className="text-[13px] font-bold">سجل القفل</div>
          <div className="overflow-x-auto rounded-lg border border-[#E2E0EE] bg-white">
            <table className="w-full text-[12.5px]">
              <thead className="bg-[#F8F7FC] text-right">
                <tr>
                  <th className="px-3 py-2">الشهر</th>
                  <th className="px-3 py-2">اتقفل</th>
                  <th className="px-3 py-2">ملاحظة</th>
                  <th className="px-3 py-2">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-t border-[#E2E0EE]">
                    <td className="px-3 py-2 font-semibold">
                      {monthLabel(h.month)}
                    </td>
                    <td className="px-3 py-2">
                      {when(h.closed_at)}
                      {h.closed_by_name ? ` · ${h.closed_by_name}` : ''}
                    </td>
                    <td className="px-3 py-2">{h.note ?? '—'}</td>
                    <td className="px-3 py-2">
                      {h.reopened_at ? (
                        <span className="text-[#9A5B00]">
                          اتفتح تاني {when(h.reopened_at)}
                          {h.reopened_by_name ? ` · ${h.reopened_by_name}` : ''}
                          {h.reopen_reason ? ` · ${h.reopen_reason}` : ''}
                        </span>
                      ) : (
                        <span className="font-semibold text-[#0A6B37]">
                          مقفول
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
