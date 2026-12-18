'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { FileUp, Upload, X } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Label } from '@kit/ui/label';
import { NativeSelect, NativeSelectOption } from '@kit/ui/native-select';
import { toast } from '@kit/ui/sonner';

import {
  type DateOrder,
  decodeStatement,
  guessMapping,
  MAX_STATEMENT_LINES,
  mappingFits,
  type ParsedTable,
  parseTable,
  readLines,
  type StatementMapping,
} from '../_lib/statement-csv';
import { importStatementAction } from '../_lib/server/finance.actions';
import type { ReconAccount } from '../_lib/server/finance.loader';

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const ACCOUNT_AR: Record<ReconAccount, string> = {
  instapay: 'إنستاباي',
  wallet: 'المحفظة',
};

function ColumnSelect({
  id,
  label,
  value,
  header,
  optional,
  onChange,
}: {
  id: string;
  label: string;
  value?: string;
  header: string[];
  optional?: boolean;
  onChange: (v: string | undefined) => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        className="w-full"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || undefined)}
      >
        {optional ? <NativeSelectOption value="">—</NativeSelectOption> : null}
        {header.map((h) => (
          <NativeSelectOption key={h} value={h}>
            {h}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

export function StatementUpload({
  account,
  savedMapping,
}: {
  account: ReconAccount;
  savedMapping: StatementMapping | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [file, setFile] = useState<{ name: string; table: ParsedTable } | null>(
    null,
  );
  const [mapping, setMapping] = useState<StatementMapping | null>(null);
  const [split, setSplit] = useState(false);

  async function pick(f: File | undefined) {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      toast.error('الملف أكبر من 5 ميجا');
      return;
    }
    if (!/\.(csv|txt)$/i.test(f.name)) {
      toast.error(
        'ارفعي الكشف CSV. لو معاكي Excel، احفظيه من Excel كـ CSV الأول',
      );
      return;
    }
    const table = parseTable(decodeStatement(await f.arrayBuffer()));
    if (table.header.length < 2 || table.rows.length === 0) {
      toast.error('مش قادرة أقرا جدول من الملف ده');
      return;
    }
    const m =
      savedMapping && mappingFits(savedMapping, table.header)
        ? savedMapping
        : guessMapping(table.header);
    setFile({ name: f.name, table });
    setMapping(m);
    setSplit(!m.amount);
  }

  const read = file && mapping ? readLines(file.table, mapping) : null;
  const lines = read?.lines ?? [];
  const totalIn = lines
    .filter((l) => l.amount > 0)
    .reduce((s, l) => s + l.amount, 0);
  const totalOut = lines
    .filter((l) => l.amount < 0)
    .reduce((s, l) => s + l.amount, 0);
  const dates = lines.map((l) => l.date).sort();
  const ready =
    lines.length > 0 &&
    lines.length <= MAX_STATEMENT_LINES &&
    Boolean(mapping?.date) &&
    Boolean(split ? mapping?.credit && mapping?.debit : mapping?.amount);

  function set(patch: Partial<StatementMapping>) {
    if (mapping) setMapping({ ...mapping, ...patch });
  }

  function upload() {
    if (!file || !mapping || !ready) return;
    const clean: StatementMapping = split
      ? { ...mapping, amount: undefined }
      : { ...mapping, credit: undefined, debit: undefined };
    startTransition(async () => {
      try {
        const res = await importStatementAction({
          account,
          fileName: file.name,
          mapping: clean,
          lines,
        });
        toast.success(
          `${res.code}: اتضاف ${res.added} سطر${res.skipped ? ` · ${res.skipped} اتخطّوا (موجودين قبل كده أو في شهر مقفول)` : ''} · اتطابق ${res.matched}`,
        );
        setFile(null);
        setMapping(null);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'فشل الرفع');
      }
    });
  }

  if (!file || !mapping) {
    return (
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-[#C9C5DF] bg-white p-6 text-center hover:bg-[#F8F7FC]">
        <FileUp className="size-6 text-[#7A00FF]" />
        <span className="text-[13.5px] font-bold">
          ارفعي كشف {ACCOUNT_AR[account]} (CSV)
        </span>
        <span className="text-muted-foreground text-[12px]">
          لحد {MAX_STATEMENT_LINES.toLocaleString('en')} سطر في الملف. السطور
          اللي اترفعت قبل كده مش بتتكرر.
        </span>
        <input
          type="file"
          accept=".csv,.txt,text/csv"
          className="sr-only"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-[#E2E0EE] bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[14px] font-extrabold">
          {file.name}{' '}
          <span className="text-muted-foreground text-[12px] font-semibold">
            · {file.table.rows.length} صف
          </span>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-8"
          disabled={pending}
          onClick={() => {
            setFile(null);
            setMapping(null);
          }}
        >
          <X className="size-4" />
        </Button>
      </div>

      <p className="text-muted-foreground text-[12px]">
        قوليلي كل معلومة في أنهي عمود. الاختيار بيتحفظ للمرة الجاية.
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        <ColumnSelect
          id="map-date"
          label="التاريخ"
          value={mapping.date}
          header={file.table.header}
          onChange={(v) => set({ date: v ?? '' })}
        />
        <div className="grid gap-1.5">
          <Label htmlFor="map-order">شكل التاريخ</Label>
          <NativeSelect
            id="map-order"
            className="w-full"
            value={mapping.dateOrder}
            onChange={(e) => set({ dateOrder: e.target.value as DateOrder })}
          >
            <NativeSelectOption value="dmy">يوم/شهر/سنة</NativeSelectOption>
            <NativeSelectOption value="mdy">شهر/يوم/سنة</NativeSelectOption>
            <NativeSelectOption value="ymd">سنة-شهر-يوم</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="map-split">المبلغ</Label>
          <NativeSelect
            id="map-split"
            className="w-full"
            value={split ? 'split' : 'one'}
            onChange={(e) => setSplit(e.target.value === 'split')}
          >
            <NativeSelectOption value="one">
              عمود واحد (السالب = خارج)
            </NativeSelectOption>
            <NativeSelectOption value="split">
              عمودين: داخل وخارج
            </NativeSelectOption>
          </NativeSelect>
        </div>
        {split ? (
          <>
            <ColumnSelect
              id="map-credit"
              label="الفلوس الداخلة"
              value={mapping.credit}
              header={file.table.header}
              onChange={(v) => set({ credit: v })}
            />
            <ColumnSelect
              id="map-debit"
              label="الفلوس الخارجة"
              value={mapping.debit}
              header={file.table.header}
              onChange={(v) => set({ debit: v })}
            />
          </>
        ) : (
          <ColumnSelect
            id="map-amount"
            label="عمود المبلغ"
            value={mapping.amount}
            header={file.table.header}
            onChange={(v) => set({ amount: v })}
          />
        )}
        <ColumnSelect
          id="map-ref"
          label="رقم العملية"
          value={mapping.reference}
          header={file.table.header}
          optional
          onChange={(v) => set({ reference: v })}
        />
        <ColumnSelect
          id="map-desc"
          label="البيان"
          value={mapping.description}
          header={file.table.header}
          optional
          onChange={(v) => set({ description: v })}
        />
      </div>

      <div className="rounded-lg bg-[#F8F7FC] p-3 text-[12.5px]">
        <div className="flex flex-wrap gap-x-4 gap-y-1 font-semibold">
          <span>{lines.length} سطر هيترفع</span>
          {dates.length ? (
            <span data-numeric>
              من {dates[0]} لـ {dates[dates.length - 1]}
            </span>
          ) : null}
          <span className="text-[#0A6B37]" data-numeric>
            داخل {money(totalIn)}
          </span>
          <span className="text-[#B3261E]" data-numeric>
            خارج {money(totalOut)}
          </span>
        </div>
        {lines.length > MAX_STATEMENT_LINES ? (
          <div className="mt-1 font-bold text-[#B3261E]">
            الملف أكبر من {MAX_STATEMENT_LINES} سطر، قسّميه على أكتر من ملف.
          </div>
        ) : null}
        {read && read.skipped.length ? (
          <details className="mt-1">
            <summary className="text-muted-foreground cursor-pointer">
              {read.skipped.length} صف اتجاهل (من غير تاريخ أو مبلغ، زي
              الإجماليات)
            </summary>
            <ul className="text-muted-foreground mt-1 space-y-0.5">
              {read.skipped.slice(0, 8).map((s) => (
                <li key={s.row}>
                  صف {s.row}: <bdi>{s.text || '—'}</bdi>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      {lines.length ? (
        <div className="overflow-x-auto rounded-lg border border-[#E2E0EE]">
          <table className="w-full text-[12px]">
            <thead className="bg-[#F8F7FC]">
              <tr>
                <th className="p-2 text-right">التاريخ</th>
                <th className="p-2 text-right">المبلغ</th>
                <th className="p-2 text-right">رقم العملية</th>
                <th className="p-2 text-right">البيان</th>
              </tr>
            </thead>
            <tbody>
              {lines.slice(0, 6).map((l, i) => (
                <tr key={i} className="border-t border-[#E2E0EE]">
                  <td className="p-2" data-numeric>
                    {l.date}
                  </td>
                  <td
                    className={`p-2 font-bold ${l.amount < 0 ? 'text-[#B3261E]' : 'text-[#0A6B37]'}`}
                    data-numeric
                  >
                    {money(l.amount)}
                  </td>
                  <td className="p-2">
                    <bdi>{l.reference || '—'}</bdi>
                  </td>
                  <td className="p-2">{l.description || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Button
        className="h-9 rounded-lg font-bold"
        disabled={pending || !ready}
        onClick={upload}
      >
        <Upload className="size-4" />
        ارفعي وطابقي
      </Button>
    </div>
  );
}
