import { Lock } from 'lucide-react';

import type { loadFinanceBundle } from '../_lib/server/finance.loader';

type Bundle = Awaited<ReturnType<typeof loadFinanceBundle>>;

export const KIND_AR: Record<string, { label: string; tone: string }> = {
  payment_received: { label: 'دفع عميل', tone: 'green' },
  order_delivered: { label: 'تسليم وتقسيم', tone: 'blue' },
  order_cancelled_paid: { label: 'إلغاء بعد الدفع', tone: 'amber' },
  order_refunded: { label: 'رد فلوس طلب', tone: 'red' },
  return_received: { label: 'مرتجع وصل', tone: 'amber' },
  return_refunded: { label: 'رد فلوس مرتجع', tone: 'red' },
  merchant_payout: { label: 'تحويل لتاجر', tone: 'violet' },
  affiliate_payout: { label: 'سحب بيّاع', tone: 'violet' },
  commission_voided: { label: 'إلغاء عمولة بيّاع', tone: 'red' },
  goods_cost: { label: 'تكلفة بضاعة اتباعت', tone: 'amber' },
  goods_cost_return: { label: 'بضاعة رجعت المخزن', tone: 'green' },
  subscription_paid: { label: 'دفع اشتراك', tone: 'green' },
  subscription_refunded: { label: 'استرداد اشتراك', tone: 'red' },
  expense: { label: 'مصروف', tone: 'red' },
  stock_purchase: { label: 'شراء بضاعة', tone: 'amber' },
  reversal: { label: 'قيد عكسي', tone: 'violet' },
};

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function when(iso: string) {
  return new Date(iso).toLocaleString('ar-EG', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function Card({
  title,
  value,
  hint,
  rows,
  tone,
}: {
  title: string;
  value: number;
  hint: string;
  rows: Array<[string, number]>;
  tone: string;
}) {
  return (
    <div className="rounded-xl border border-[#E2E0EE] bg-white p-3">
      <div className="text-muted-foreground text-[12px] font-semibold">
        {title}
      </div>
      <div
        className="num mt-1 text-[20px] font-extrabold"
        style={{ color: tone }}
        data-numeric
      >
        {money(value)}
      </div>
      <div className="text-muted-foreground text-[11.5px]">{hint}</div>
      {rows.length > 0 ? (
        <div className="mt-2 space-y-0.5 border-t border-dashed border-[#E2E0EE] pt-2">
          {rows.map(([label, n]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-2 text-[12px]"
            >
              <span className="truncate">{label}</span>
              <span className="num shrink-0 font-semibold" data-numeric>
                {money(n)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function LedgerTab({ data }: { data: Bundle }) {
  const names = new Map(data.balances.map((b) => [b.account, b.name_ar]));
  const of = (account: string) =>
    data.balances.filter((b) => b.account === account);
  const total = (accounts: string[]) =>
    data.balances
      .filter((b) => accounts.includes(b.account))
      .reduce((sum, b) => sum + b.balance, 0);
  const rows = (accounts: string[]) =>
    data.balances
      .filter((b) => accounts.includes(b.account) && b.balance !== 0)
      .map((b) => [b.name_ar, b.balance] as [string, number]);

  const cash = ['cash_instapay', 'cash_wallet'];
  const revenue = data.balances
    .filter((b) => b.kind === 'revenue')
    .map((b) => b.account);
  const merchants = of('merchant_payable').filter((b) => b.merchant);

  return (
    <div className="space-y-4">
      <p className="by-note !my-0 flex items-start gap-2">
        <Lock className="mt-0.5 size-4 shrink-0" />
        الدفتر بيتكتب لوحده من الطلبات (الدفع، التسليم، الإلغاء، المرتجع، ورد
        الفلوس)، ومن دفع الاشتراكات، وتكلفة منتجات بياعين اللي اتباعت، والمصاريف.
        كل قيد مدينه قد دائنه بالظبط، ومفيش قيد بيتعدّل أو يتمسح. باقي التبويبات
        لسه أرقام تجريبية لحد المرحلة 4.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Card
          title="الفلوس اللي في حساباتنا"
          value={total(cash)}
          hint="اللي اتحوّل لنا ناقص اللي رجع"
          rows={rows(cash)}
          tone="#0B0F2E"
        />
        <Card
          title="فلوس عملاء لطلبات ما اتسلّمتش"
          value={total(['customer_deposits'])}
          hint="مش إيراد لسه"
          rows={[]}
          tone="#585C78"
        />
        <Card
          title="لازم ترجع للعملاء"
          value={total(['refunds_payable'])}
          hint="إلغاء بعد الدفع ومرتجعات وصلت"
          rows={[]}
          tone="#B3261E"
        />
        <Card
          title="مستحقات التجار"
          value={total(['merchant_payable'])}
          hint="بالسالب = التاجر عليه فلوس"
          rows={merchants
            .filter((b) => b.balance !== 0)
            .map((b) => [String(b.merchant), b.balance])}
          tone="#E07A00"
        />
        <Card
          title="إيراد بياعين"
          value={total(revenue)}
          hint="قبل تكلفة البضاعة والمصاريف"
          rows={rows(revenue)}
          tone="#0A6B37"
        />
      </div>

      {data.journal.length === 0 ? (
        <div className="text-muted-foreground rounded-xl border border-dashed border-[#E2E0EE] p-8 text-center text-sm">
          لسه مفيش قيود. أول قيد بيتكتب لما يتأكد دفع أول طلب.
        </div>
      ) : (
        <div className="space-y-3">
          {data.journal.map((e) => {
            const kind = KIND_AR[e.kind] ?? { label: e.kind, tone: 'violet' };
            return (
              <div
                key={e.id}
                className="overflow-hidden rounded-xl border border-[#E2E0EE] bg-white"
              >
                <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E0EE] bg-[#F8F7FC] px-3 py-2">
                  <span className="text-[13px] font-extrabold" data-numeric>
                    {e.code}
                  </span>
                  <span className={`by-st ${kind.tone}`}>{kind.label}</span>
                  {e.order_code ? (
                    <span className="text-[12.5px] font-semibold" data-numeric>
                      {e.order_code}
                    </span>
                  ) : null}
                  {e.return_code ? (
                    <span className="text-[12.5px] font-semibold" data-numeric>
                      · {e.return_code}
                    </span>
                  ) : null}
                  <span className="text-muted-foreground ms-auto text-[12px]">
                    {e.posted_by_name ?? '—'} · {when(e.posted_at)}
                  </span>
                </div>
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="text-muted-foreground text-[11.5px]">
                      <th className="px-3 pt-2 text-right font-semibold">
                        الحساب
                      </th>
                      <th className="w-32 px-3 pt-2 text-left font-semibold">
                        مدين
                      </th>
                      <th className="w-32 px-3 pt-2 text-left font-semibold">
                        دائن
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.lines.map((l) => (
                      <tr key={l.id}>
                        <td
                          className={`px-3 py-1 ${l.credit > 0 ? 'ps-8' : ''}`}
                        >
                          {names.get(l.account) ?? l.account}
                          {l.merchant || l.affiliate ? (
                            <span className="text-muted-foreground">
                              {' '}
                              · {l.merchant ?? l.affiliate}
                            </span>
                          ) : null}
                        </td>
                        <td className="num px-3 py-1 text-left" data-numeric>
                          {l.debit > 0 ? money(l.debit) : ''}
                        </td>
                        <td className="num px-3 py-1 text-left" data-numeric>
                          {l.credit > 0 ? money(l.credit) : ''}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-[#E2E0EE] font-bold">
                      <td className="text-muted-foreground px-3 py-1.5 text-[12px] font-medium">
                        {e.memo}
                      </td>
                      <td className="num px-3 py-1.5 text-left" data-numeric>
                        {money(e.amount)}
                      </td>
                      <td className="num px-3 py-1.5 text-left" data-numeric>
                        {money(e.lines.reduce((sum, l) => sum + l.credit, 0))}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
