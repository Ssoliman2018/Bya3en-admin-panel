'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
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
  paySettlementAction,
  prepareSettlementsAction,
} from '../_lib/server/finance.actions';
import type { loadFinanceBundle } from '../_lib/server/finance.loader';

type Bundle = Awaited<ReturnType<typeof loadFinanceBundle>>;
type Settlement = Bundle['settlements'][number];

const METHOD: Record<string, string> = {
  ip: 'إنستاباي',
  wallet: 'محفظة',
  bank: 'بنك',
};

const HELD: Record<'docs' | 'no_account', string> = {
  docs: 'متوقفة · المستندات ناقصة',
  no_account: 'متوقفة · مفيش حساب استلام',
};

function fmt(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function Head({ children }: { children?: React.ReactNode }) {
  return <TableHead className="text-right font-bold">{children}</TableHead>;
}

/**
 * Merchant settlements from the ledger: what each merchant earned on delivered
 * orders after the return window, minus returns. Prepared every Saturday (or
 * on demand by finance); paid by the Super Admin, oldest first, with the
 * transfer reference.
 */
export function SettleTab({ data }: { data: Bundle }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [refs, setRefs] = useState<Record<string, string>>({});
  const { canPay, canPrepare } = data.permissions;

  const live = data.settlements.filter((s) => !s.legacy);
  const queue = live
    .filter((s) => s.status === 'due')
    .sort((a, b) => Number(a.seq_no) - Number(b.seq_no));
  const paid = live.filter((s) => s.status === 'paid');
  const legacy = data.settlements.filter((s) => s.legacy);
  // The first one that can be paid now; held ones do not block the queue.
  const next = queue.find((s) => !s.held);

  function prepare() {
    startTransition(async () => {
      try {
        const r = await prepareSettlementsAction({});
        toast.success(
          r.created
            ? `اتجهّز ${r.created} تسوية بإجمالي ${fmt(r.total)} EGP`
            : 'مفيش فلوس جاهزة للتسوية دلوقتي',
        );
        if (r.held) toast.warning(`${r.held} تاجر متوقف لأن المستندات ناقصة`);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'فشل');
      }
    });
  }

  function pay(s: Settlement) {
    const reference = (refs[s.id] ?? '').trim();
    startTransition(async () => {
      try {
        const r = await paySettlementAction({
          settlementId: s.id,
          reference,
        });
        toast.success(`اتسجّل تحويل ${r.code} في الدفتر (${r.entry})`);
        setRefs((x) => ({ ...x, [s.id]: '' }));
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'فشل');
      }
    });
  }

  const payTo = (s: Settlement) =>
    s.pay_account ? (
      <span>
        {METHOD[s.pay_method ?? ''] ?? s.pay_method}{' '}
        <span data-numeric dir="ltr">
          {s.pay_account}
        </span>
      </span>
    ) : (
      <span className="text-muted-foreground">—</span>
    );

  return (
    <>
      <div className="by-note">
        التسوية = اللي التاجر بياخده من الطلبات المسلّمة (سعر البيع بعد خصم
        بياعين) بعد ما مهلة المرتجعات تخلص، ناقص المرتجعات. بتتجهّز كل سبت الصبح.
        الـ Super Admin بس اللي بيحوّل، الأقدم الأول، وبرقم التحويل. التاجر اللي
        مستنداته ناقصة والمهلة خلصت تسويته بتستنى.
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[14px] font-bold">
          مستنية التحويل{' '}
          <span className="text-muted-foreground font-semibold" data-numeric>
            ({queue.length})
          </span>
        </h3>
        {canPrepare ? (
          <Button
            size="sm"
            variant="outline"
            className="h-8 rounded-lg text-[12px] font-bold"
            disabled={pending}
            onClick={prepare}
          >
            جهّز التسويات الجاهزة دلوقتي
          </Button>
        ) : null}
      </div>

      <div className="border-border overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow className="bg-[#F8F7FC] hover:bg-[#F8F7FC]">
              <Head>الدور</Head>
              <Head>التسوية</Head>
              <Head>التاجر</Head>
              <Head>مبيعات العملاء</Head>
              <Head>خصم بياعين</Head>
              <Head>المرتجعات</Head>
              <Head>يتحوّل</Head>
              <Head>على</Head>
              <Head />
            </TableRow>
          </TableHeader>
          <TableBody>
            {queue.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={9}
                  className="text-muted-foreground py-6 text-center"
                >
                  مفيش تسويات مستنية التحويل
                </TableCell>
              </TableRow>
            ) : null}
            {queue.map((s, i) => (
              <TableRow key={s.id}>
                <TableCell data-numeric>{i + 1}</TableCell>
                <TableCell>
                  <b data-numeric>{s.code}</b>
                  <div className="text-muted-foreground text-[11px]">
                    {s.period_label} ·{' '}
                    <span data-numeric>{s.entries_count}</span> حركة
                  </div>
                </TableCell>
                <TableCell>{s.merchant_name}</TableCell>
                <TableCell data-numeric>{fmt(s.gross_egp)}</TableCell>
                <TableCell data-numeric>−{fmt(s.fee_egp)}</TableCell>
                <TableCell data-numeric>
                  {s.refund_egp ? `−${fmt(s.refund_egp)}` : '—'}
                </TableCell>
                <TableCell className="font-bold" data-numeric>
                  {fmt(s.net_egp)}
                </TableCell>
                <TableCell>{payTo(s)}</TableCell>
                <TableCell>
                  {s.held ? (
                    <span className="by-st red">{HELD[s.held]}</span>
                  ) : canPay ? (
                    <div className="flex items-center gap-2">
                      <Input
                        className="h-8 w-36 text-[12px]"
                        dir="ltr"
                        placeholder="رقم التحويل"
                        value={refs[s.id] ?? ''}
                        disabled={pending || s.id !== next?.id}
                        onChange={(e) =>
                          setRefs((x) => ({ ...x, [s.id]: e.target.value }))
                        }
                      />
                      <Button
                        size="sm"
                        className="h-8 rounded-lg text-[12px] font-bold"
                        disabled={
                          pending ||
                          s.id !== next?.id ||
                          (refs[s.id] ?? '').trim().length < 3
                        }
                        onClick={() => pay(s)}
                      >
                        اتحوّلت
                      </Button>
                    </div>
                  ) : (
                    <span className="by-st amber">مستنية الـ Super Admin</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {paid.length ? (
        <>
          <h3 className="text-[14px] font-bold">اتحوّلت</h3>
          <div className="border-border overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#F8F7FC] hover:bg-[#F8F7FC]">
                  <Head>التسوية</Head>
                  <Head>التاجر</Head>
                  <Head>المبلغ</Head>
                  <Head>على</Head>
                  <Head>رقم التحويل</Head>
                  <Head>اتحوّلت</Head>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paid.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <b data-numeric>{s.code}</b>
                    </TableCell>
                    <TableCell>{s.merchant_name}</TableCell>
                    <TableCell className="font-bold" data-numeric>
                      {fmt(s.net_egp)}
                    </TableCell>
                    <TableCell>{payTo(s)}</TableCell>
                    <TableCell data-numeric dir="ltr">
                      {s.payout_reference}
                    </TableCell>
                    <TableCell>
                      <span data-numeric>{s.settled_at}</span>
                      {s.paid_by_name ? (
                        <div className="text-muted-foreground text-[11px]">
                          {s.paid_by_name}
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : null}

      {legacy.length ? (
        <details className="text-[13px]">
          <summary className="text-muted-foreground cursor-pointer font-semibold">
            تسويات النموذج القديم (بيانات تجريبية، مش في الدفتر ·{' '}
            <span data-numeric>{legacy.length}</span>)
          </summary>
          <div className="border-border mt-2 overflow-hidden rounded-xl border opacity-70">
            <Table>
              <TableBody>
                {legacy.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell data-numeric>{s.code}</TableCell>
                    <TableCell>{s.merchant_name}</TableCell>
                    <TableCell>{s.period_label}</TableCell>
                    <TableCell data-numeric>{fmt(s.net_egp)}</TableCell>
                    <TableCell>
                      {s.status === 'paid' ? 'اتحوّل' : 'مستحق'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </details>
      ) : null}
    </>
  );
}
