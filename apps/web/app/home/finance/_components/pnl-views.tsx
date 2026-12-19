import Link from 'next/link';

import pathsConfig from '~/config/paths.config';

import {
  breakdownHref,
  monthLabel,
  type PnlChannel,
  type PnlPoint,
  type PnlRow,
  pnlValue,
  PNL_ROW,
  value,
  visibleRows,
} from '../_lib/pnl';

const BASE = pathsConfig.app.finance;

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function short(n: number) {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return Math.round(n).toLocaleString('en-EG');
}

/** A number that opens the orders behind it. */
export function Drill({
  row,
  month,
  channel,
  amount,
  format = money,
  className,
}: {
  row: PnlRow;
  month: string;
  channel?: PnlChannel;
  amount: number;
  format?: (n: number) => string;
  className?: string;
}) {
  // Costs read as money going out: 300 of expenses shows as −300.
  const shown = row.kind === 'cost' ? -amount : amount;
  const text = row.count
    ? String(amount)
    : `${shown < 0 ? '−' : ''}${format(Math.abs(shown))}`;
  if (!amount) {
    return (
      <span className={`text-muted-foreground ${className ?? ''}`} data-numeric>
        {row.count ? '0' : '—'}
      </span>
    );
  }
  return (
    <Link
      href={breakdownHref(BASE, row.key, month, channel)}
      className={`underline decoration-dotted underline-offset-4 hover:text-[#7A00FF] ${className ?? ''}`}
      data-numeric
      title="شوفي الطلبات اللي ورا الرقم ده"
    >
      {text}
    </Link>
  );
}

export function MonthPicker({
  months,
  month,
  href,
}: {
  months: string[];
  month: string;
  href: (m: string) => string;
}) {
  return (
    <nav className="by-wtabs">
      {[...months].reverse().map((m) => (
        <Link key={m} href={href(m)} className={m === month ? 'on' : undefined}>
          {monthLabel(m)}
        </Link>
      ))}
    </nav>
  );
}

const CARDS: Array<[string, string]> = [
  ['gmv', '#0B0F2E'],
  ['net_revenue', '#7A00FF'],
  ['gross_profit', '#0A8FB8'],
  ['opex', '#B3261E'],
  ['net_profit', '#0A6B37'],
  ['commission', '#C21FB5'],
];

export function PnlCards({
  points,
  month,
}: {
  points: PnlPoint[];
  month: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {CARDS.map(([key, color]) => {
        const row = PNL_ROW.get(key)!;
        const amount = pnlValue(points, row, month);
        return (
          <div
            key={key}
            className="by-card"
            style={{ borderTop: `3px solid ${color}` }}
          >
            <div className="text-muted-foreground text-[12px] font-semibold">
              {row.label}
            </div>
            <div className="mt-1 text-[22px] font-extrabold" style={{ color }}>
              <Drill row={row} month={month} amount={amount} format={short} />
            </div>
            {row.hint ? (
              <div className="text-muted-foreground mt-1 text-[11.5px]">
                {row.hint}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The month's statement, top to bottom. */
export function PnlStatement({
  points,
  month,
}: {
  points: PnlPoint[];
  month: string;
}) {
  const rows = visibleRows(points, [month]);
  return (
    <div className="overflow-hidden rounded-xl border border-[#E2E0EE] bg-white">
      {rows.map((row) => {
        const amount = pnlValue(points, row, month);
        const total = row.kind === 'total';
        return (
          <div
            key={row.key}
            className={`flex items-center justify-between gap-3 border-b border-[#E2E0EE] px-4 py-2 text-[13px] last:border-0 ${
              total ? 'bg-[#F8F7FC] font-extrabold' : ''
            } ${row.kind === 'info' ? 'text-muted-foreground' : ''}`}
          >
            <span
              className={
                row.kind === 'revenue' || row.kind === 'cost' ? 'ps-3' : ''
              }
            >
              {row.label}
              {row.hint ? (
                <span className="text-muted-foreground ms-2 text-[11px] font-normal">
                  {row.hint}
                </span>
              ) : null}
            </span>
            <Drill
              row={row}
              month={month}
              amount={amount}
              className={
                row.key === 'net_profit'
                  ? amount < 0
                    ? 'text-[#B3261E]'
                    : 'text-[#0A6B37]'
                  : row.kind === 'cost'
                    ? 'text-[#B3261E]'
                    : ''
              }
            />
          </div>
        );
      })}
    </div>
  );
}

const SPLIT_ROWS = [
  'orders',
  'gmv',
  'returns',
  'sales_own',
  'marketplace_fee',
  'service_fee_income',
  'shipping_income',
  'return_fee_income',
  'cost_of_goods',
  'commission',
];

/** Direct orders against orders that came through a seller's link. */
export function ChannelSplit({
  points,
  month,
}: {
  points: PnlPoint[];
  month: string;
}) {
  const orderProfit = (channel: PnlChannel) =>
    value(points, 'gross_profit', month, channel);
  return (
    <div className="overflow-x-auto rounded-xl border border-[#E2E0EE] bg-white">
      <table className="w-full text-[13px]">
        <thead className="bg-[#F8F7FC]">
          <tr>
            <th className="p-2 text-right" />
            <th className="p-2 text-right">طلبات مباشرة</th>
            <th className="p-2 text-right">عن طريق بيّاع</th>
          </tr>
        </thead>
        <tbody>
          {SPLIT_ROWS.map((key) => {
            const row = PNL_ROW.get(key)!;
            const direct = pnlValue(points, row, month, 'direct');
            const link = pnlValue(points, row, month, 'link');
            if (!direct && !link && key !== 'orders') return null;
            return (
              <tr key={key} className="border-t border-[#E2E0EE]">
                <td className="p-2 font-semibold">{row.label}</td>
                <td className="p-2">
                  <Drill
                    row={row}
                    month={month}
                    channel="direct"
                    amount={direct}
                  />
                </td>
                <td className="p-2">
                  <Drill row={row} month={month} channel="link" amount={link} />
                </td>
              </tr>
            );
          })}
          <tr className="border-t border-[#E2E0EE] bg-[#F8F7FC] font-extrabold">
            <td className="p-2">ربح الطلبات قبل المصاريف</td>
            {(['direct', 'link'] as const).map((c) => (
              <td key={c} className="p-2">
                <Drill
                  row={PNL_ROW.get('gross_profit')!}
                  month={month}
                  channel={c}
                  amount={orderProfit(c)}
                />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="text-muted-foreground border-t border-[#E2E0EE] p-2 text-[11.5px]">
        الاشتراكات والمصاريف مش مربوطة بطلبات، فمش داخلة في التقسيمة دي.
      </p>
    </div>
  );
}

/** Months side by side. */
export function PnlTable({
  points,
  months,
}: {
  points: PnlPoint[];
  months: string[];
}) {
  const rows = visibleRows(points, months);
  return (
    <div className="overflow-x-auto rounded-xl border border-[#E2E0EE] bg-white">
      <table className="w-full text-[12.5px]">
        <thead className="bg-[#F8F7FC]">
          <tr>
            <th className="p-2 text-right">البند</th>
            {months.map((m) => (
              <th key={m} className="p-2 text-right whitespace-nowrap">
                {monthLabel(m)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className={`border-t border-[#E2E0EE] ${row.kind === 'total' ? 'bg-[#F8F7FC] font-extrabold' : ''} ${
                row.kind === 'info' ? 'text-muted-foreground' : ''
              }`}
            >
              <td className="p-2 whitespace-nowrap">{row.label}</td>
              {months.map((m) => (
                <td key={m} className="p-2 whitespace-nowrap">
                  <Drill
                    row={row}
                    month={m}
                    amount={pnlValue(points, row, m)}
                    format={short}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
