'use client';

import { useState, useTransition } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Check, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { NativeSelect, NativeSelectOption } from '@kit/ui/native-select';
import { toast } from '@kit/ui/sonner';

import pathsConfig from '~/config/paths.config';

import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_AR,
  type ExpenseCategory,
} from '../_lib/finance.constants';
import {
  deleteStatementAction,
  explainEntryAction,
  explainLineAction,
  lineToExpenseAction,
  reconMatchAction,
  reconUnmatchAction,
  rematchAction,
} from '../_lib/server/finance.actions';
import type {
  ReconAccount,
  ReconData,
  ReconLine,
  ReconMovement,
} from '../_lib/server/finance.loader';
import type { StatementMapping } from '../_lib/statement-csv';
import { KIND_AR } from './ledger-tab';
import { StatementUpload } from './statement-upload';

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function day(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString('ar-EG', {
    day: 'numeric',
    month: 'short',
  });
}

const MATCH_AR: Record<string, string> = {
  reference: 'برقم العملية',
  amount_date: 'بالمبلغ والتاريخ',
  manual: 'يدوي',
};

const ACCOUNTS: Array<{ id: ReconAccount; label: string }> = [
  { id: 'instapay', label: 'إنستاباي' },
  { id: 'wallet', label: 'المحفظة' },
];

function Amount({ value }: { value: number }) {
  return (
    <span
      className={`font-bold ${value < 0 ? 'text-[#B3261E]' : 'text-[#0A6B37]'}`}
      data-numeric
    >
      {value > 0 ? '+' : ''}
      {money(value)}
    </span>
  );
}

function KindBadge({ kind }: { kind: string }) {
  const k = KIND_AR[kind] ?? { label: kind, tone: 'violet' };
  return <span className={`by-st ${k.tone}`}>{k.label}</span>;
}

type Mode =
  | { line: string; kind: 'match'; entry: string }
  | { line: string; kind: 'explain'; note: string }
  | {
      line: string;
      kind: 'expense';
      category: ExpenseCategory;
      description: string;
    }
  | { entry: string; kind: 'explainEntry'; note: string };

export function ReconTab({
  recon,
  canEdit,
}: {
  recon: ReconData;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<Mode | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  function run(action: () => Promise<unknown>, ok: string) {
    startTransition(async () => {
      try {
        await action();
        toast.success(ok);
        setMode(null);
        setConfirmDelete(null);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'فشل');
      }
    });
  }

  const candidatesFor = (line: ReconLine) =>
    recon.candidates
      .filter((c) => c.amount_egp === line.amount_egp)
      .sort(
        (a, b) =>
          Math.abs(Date.parse(a.entry_date) - Date.parse(line.tx_date)) -
          Math.abs(Date.parse(b.entry_date) - Date.parse(line.tx_date)),
      );

  const totals = recon.days.reduce(
    (t, d) => ({
      lines: t.lines + d.lines,
      matched: t.matched + d.matched,
      explained: t.explained + d.explained,
    }),
    { lines: 0, matched: 0, explained: 0 },
  );
  const openCount = recon.open.length + recon.missing.length;

  const href = (a: ReconAccount) =>
    `${pathsConfig.app.finance}?tab=recon&acct=${a}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="by-wtabs">
          {ACCOUNTS.map((a) => (
            <Link
              key={a.id}
              href={href(a.id)}
              className={recon.account === a.id ? 'on' : undefined}
            >
              {a.label}
            </Link>
          ))}
        </nav>
        {canEdit && recon.statements.length ? (
          <Button
            size="sm"
            variant="outline"
            className="h-8 rounded-lg text-[12px] font-bold"
            disabled={pending}
            onClick={() =>
              run(
                () => rematchAction({ account: recon.account }),
                'اتطابق اللي اتلقى',
              )
            }
          >
            <RefreshCw className="size-3.5" />
            طابقي تاني
          </Button>
        ) : null}
      </div>

      <p className="by-note !my-0">
        كل سطر في الكشف لازم يقابله قيد في الدفتر، وكل فلوس دخلت أو خرجت عندنا
        لازم تبان في الكشف. المطابقة بتتعمل لوحدها برقم العملية، أو بالمبلغ لو
        فيه قيد واحد بس قريب منه في التاريخ. اللي يفضل فرق، يا تطابقيه بإيدك، يا
        تكتبي شرحه، يا تصلّحيه بقيد (زي رسوم البنك تتسجّل مصروف). المطابقة مش
        بتعدّل الدفتر.
      </p>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['فروقات مفتوحة', openCount, openCount ? '#B3261E' : '#0A6B37'],
          ['سطور في الكشف', totals.lines, '#0B0F2E'],
          ['اتطابقت', totals.matched, '#0A6B37'],
          [
            'ليها شرح',
            totals.explained + recon.explainedEntries.length,
            '#E07A00',
          ],
        ].map(([label, value, color]) => (
          <div
            key={String(label)}
            className="rounded-xl border border-[#E2E0EE] bg-white p-3"
          >
            <div className="text-muted-foreground text-[12px] font-semibold">
              {label}
            </div>
            <div
              className="mt-1 text-[22px] font-extrabold"
              style={{ color: String(color) }}
              data-numeric
            >
              {value}
            </div>
          </div>
        ))}
      </div>

      {canEdit ? (
        <StatementUpload
          key={recon.account}
          account={recon.account}
          savedMapping={recon.mapping as StatementMapping | null}
        />
      ) : null}

      {recon.open.length ? (
        <section className="space-y-2">
          <h3 className="text-[14px] font-extrabold">
            في الكشف ومش لاقيين له قيد ({recon.open.length})
          </h3>
          <div className="divide-y divide-[#E2E0EE] overflow-hidden rounded-xl border border-[#E2E0EE] bg-white">
            {recon.open.map((l) => {
              const cands = candidatesFor(l);
              const active = mode && 'line' in mode && mode.line === l.id;
              return (
                <div key={l.id} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Amount value={l.amount_egp} />
                    <span className="text-[12.5px]" data-numeric>
                      {day(l.tx_date)}
                    </span>
                    {l.reference ? (
                      <bdi className="text-[12.5px] font-semibold">
                        {l.reference}
                      </bdi>
                    ) : null}
                    <span className="text-muted-foreground text-[12.5px]">
                      {l.description}
                    </span>
                    <span className="text-muted-foreground ms-auto text-[11px]">
                      {l.statement_code}
                    </span>
                  </div>
                  {canEdit && !active ? (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 rounded-lg text-[12px]"
                        disabled={pending || cands.length === 0}
                        title={
                          cands.length
                            ? undefined
                            : 'مفيش قيد بنفس المبلغ على الحساب ده'
                        }
                        onClick={() =>
                          setMode({
                            line: l.id,
                            kind: 'match',
                            entry: cands[0]?.entry_id ?? '',
                          })
                        }
                      >
                        طابقيه مع قيد ({cands.length})
                      </Button>
                      {l.amount_egp < 0 ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 rounded-lg text-[12px]"
                          disabled={pending}
                          onClick={() =>
                            setMode({
                              line: l.id,
                              kind: 'expense',
                              category: 'transfer_fees',
                              description: l.description || '',
                            })
                          }
                        >
                          سجّليه مصروف
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 rounded-lg text-[12px]"
                        disabled={pending}
                        onClick={() =>
                          setMode({ line: l.id, kind: 'explain', note: '' })
                        }
                      >
                        اكتبي شرح
                      </Button>
                    </div>
                  ) : null}

                  {active && mode.kind === 'match' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <NativeSelect
                        className="min-w-[280px]"
                        value={mode.entry}
                        onChange={(e) =>
                          setMode({ ...mode, entry: e.target.value })
                        }
                      >
                        {cands.map((c) => (
                          <NativeSelectOption
                            key={c.entry_id}
                            value={c.entry_id}
                          >
                            {c.code} · {c.entry_date} ·{' '}
                            {KIND_AR[c.kind]?.label ?? c.kind}
                            {c.reference ? ` · ${c.reference}` : ''}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                      <Button
                        size="sm"
                        className="h-8 rounded-lg text-[12px] font-bold"
                        disabled={pending || !mode.entry}
                        onClick={() =>
                          run(
                            () =>
                              reconMatchAction({
                                lineId: l.id,
                                entryId: mode.entry,
                              }),
                            'اتطابق',
                          )
                        }
                      >
                        <Check className="size-3.5" />
                        طابقي
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-[12px]"
                        onClick={() => setMode(null)}
                      >
                        رجوع
                      </Button>
                    </div>
                  ) : null}

                  {active && mode.kind === 'explain' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Input
                        autoFocus
                        className="h-8 max-w-[420px] text-[12.5px]"
                        placeholder="مثلاً: تحويل بين حساباتنا"
                        maxLength={300}
                        value={mode.note}
                        onChange={(e) =>
                          setMode({ ...mode, note: e.target.value })
                        }
                      />
                      <Button
                        size="sm"
                        className="h-8 rounded-lg text-[12px] font-bold"
                        disabled={pending || mode.note.trim().length < 5}
                        onClick={() =>
                          run(
                            () =>
                              explainLineAction({
                                lineId: l.id,
                                note: mode.note,
                              }),
                            'اتسجّل الشرح',
                          )
                        }
                      >
                        احفظي
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-[12px]"
                        onClick={() => setMode(null)}
                      >
                        رجوع
                      </Button>
                    </div>
                  ) : null}

                  {active && mode.kind === 'expense' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <NativeSelect
                        value={mode.category}
                        onChange={(e) =>
                          setMode({
                            ...mode,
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
                      <Input
                        className="h-8 max-w-[320px] text-[12.5px]"
                        placeholder="وصف المصروف"
                        maxLength={300}
                        value={mode.description}
                        onChange={(e) =>
                          setMode({ ...mode, description: e.target.value })
                        }
                      />
                      <Button
                        size="sm"
                        className="h-8 rounded-lg text-[12px] font-bold"
                        disabled={pending || mode.description.trim().length < 3}
                        onClick={() =>
                          run(
                            () =>
                              lineToExpenseAction({
                                lineId: l.id,
                                category: mode.category,
                                description: mode.description,
                              }),
                            'اتسجّل مصروف واتطابق',
                          )
                        }
                      >
                        سجّلي
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-[12px]"
                        onClick={() => setMode(null)}
                      >
                        رجوع
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {recon.missing.length ? (
        <section className="space-y-2">
          <h3 className="text-[14px] font-extrabold">
            عندنا في الدفتر ومش في الكشف ({recon.missing.length})
          </h3>
          <div className="divide-y divide-[#E2E0EE] overflow-hidden rounded-xl border border-[#E2E0EE] bg-white">
            {recon.missing.map((m: ReconMovement) => {
              const active =
                mode?.kind === 'explainEntry' && mode.entry === m.entry_id;
              return (
                <div key={m.entry_id} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Amount value={m.amount_egp} />
                    <span className="text-[12.5px]" data-numeric>
                      {day(m.entry_date)}
                    </span>
                    <span className="text-[12.5px] font-bold" data-numeric>
                      {m.code}
                    </span>
                    <KindBadge kind={m.kind} />
                    {m.reference ? (
                      <bdi className="text-[12.5px] font-semibold">
                        {m.reference}
                      </bdi>
                    ) : null}
                    <span className="text-muted-foreground text-[12px]">
                      {m.memo}
                    </span>
                  </div>
                  {canEdit && !active ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 rounded-lg text-[12px]"
                      disabled={pending}
                      onClick={() =>
                        setMode({
                          entry: m.entry_id,
                          kind: 'explainEntry',
                          note: '',
                        })
                      }
                    >
                      اكتبي شرح
                    </Button>
                  ) : null}
                  {active ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Input
                        autoFocus
                        className="h-8 max-w-[420px] text-[12.5px]"
                        placeholder="مثلاً: التحويل هيظهر في كشف بكرة"
                        maxLength={300}
                        value={mode.note}
                        onChange={(e) =>
                          setMode({ ...mode, note: e.target.value })
                        }
                      />
                      <Button
                        size="sm"
                        className="h-8 rounded-lg text-[12px] font-bold"
                        disabled={pending || mode.note.trim().length < 5}
                        onClick={() =>
                          run(
                            () =>
                              explainEntryAction({
                                entryId: m.entry_id,
                                account: recon.account,
                                note: mode.note,
                              }),
                            'اتسجّل الشرح',
                          )
                        }
                      >
                        احفظي
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-[12px]"
                        onClick={() => setMode(null)}
                      >
                        رجوع
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {recon.statements.length && openCount === 0 ? (
        <div className="rounded-xl border border-[#BFE5CD] bg-[#EEF9F2] p-4 text-[13px] font-bold text-[#0A6B37]">
          مفيش فروقات مفتوحة على{' '}
          {recon.account === 'instapay' ? 'إنستاباي' : 'المحفظة'}.
        </div>
      ) : null}

      {recon.days.length ? (
        <section className="space-y-2">
          <h3 className="text-[14px] font-extrabold">يوم بيوم</h3>
          <div className="overflow-x-auto rounded-xl border border-[#E2E0EE] bg-white">
            <table className="w-full text-[12.5px]">
              <thead className="bg-[#F8F7FC]">
                <tr>
                  <th className="p-2 text-right">اليوم</th>
                  <th className="p-2 text-right">داخل</th>
                  <th className="p-2 text-right">خارج</th>
                  <th className="p-2 text-right">سطور</th>
                  <th className="p-2 text-right">اتطابق</th>
                  <th className="p-2 text-right">ليها شرح</th>
                  <th className="p-2 text-right">فروقات</th>
                </tr>
              </thead>
              <tbody>
                {recon.days.map((d) => {
                  const open = d.open_lines + d.open_entries;
                  return (
                    <tr key={d.day} className="border-t border-[#E2E0EE]">
                      <td className="p-2 font-semibold" data-numeric>
                        {day(d.day)}
                      </td>
                      <td className="p-2" data-numeric>
                        {money(d.statement_in)}
                      </td>
                      <td className="p-2" data-numeric>
                        {money(d.statement_out)}
                      </td>
                      <td className="p-2" data-numeric>
                        {d.lines}
                      </td>
                      <td className="p-2" data-numeric>
                        {d.matched}
                      </td>
                      <td className="p-2" data-numeric>
                        {d.explained}
                      </td>
                      <td className="p-2">
                        <span className={`by-st ${open ? 'red' : 'green'}`}>
                          {open ? open : 'تمام'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {recon.done.length || recon.explainedEntries.length ? (
        <details className="rounded-xl border border-[#E2E0EE] bg-white p-3">
          <summary className="cursor-pointer text-[13.5px] font-extrabold">
            اللي اتطابق أو ليه شرح (آخر{' '}
            {recon.done.length + recon.explainedEntries.length})
          </summary>
          <div className="mt-2 divide-y divide-[#E2E0EE]">
            {recon.done.map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[12.5px]"
              >
                <Amount value={l.amount_egp} />
                <span data-numeric>{day(l.tx_date)}</span>
                {l.reference ? <bdi>{l.reference}</bdi> : null}
                {l.entry ? (
                  <>
                    <span className="font-bold" data-numeric>
                      ← {l.entry.code}
                    </span>
                    <KindBadge kind={l.entry.kind} />
                    <span className="text-muted-foreground">
                      {MATCH_AR[l.match_kind ?? ''] ?? ''}
                      {l.match_kind === 'manual' && l.matched_by_name
                        ? ` · ${l.matched_by_name}`
                        : ''}
                    </span>
                  </>
                ) : (
                  <span className="text-[#E07A00]">
                    شرح: {l.explanation}
                    {l.explained_by_name ? ` · ${l.explained_by_name}` : ''}
                  </span>
                )}
                {canEdit ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ms-auto h-7 text-[11.5px]"
                    disabled={pending}
                    onClick={() =>
                      run(
                        () =>
                          l.entry
                            ? reconUnmatchAction({ lineId: l.id })
                            : explainLineAction({ lineId: l.id, note: '' }),
                        'رجع للفروقات',
                      )
                    }
                  >
                    {l.entry ? 'فكّي المطابقة' : 'شيلي الشرح'}
                  </Button>
                ) : null}
              </div>
            ))}
            {recon.explainedEntries.map((n) => (
              <div
                key={n.entry_id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[12.5px]"
              >
                <span className="font-bold" data-numeric>
                  {n.code}
                </span>
                <KindBadge kind={n.kind} />
                <span className="text-muted-foreground">
                  مش في الكشف · {n.memo}
                </span>
                <span className="text-[#E07A00]">
                  شرح: {n.note}
                  {n.noted_by_name ? ` · ${n.noted_by_name}` : ''}
                </span>
                {canEdit ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ms-auto h-7 text-[11.5px]"
                    disabled={pending}
                    onClick={() =>
                      run(
                        () =>
                          explainEntryAction({
                            entryId: n.entry_id,
                            account: recon.account,
                            note: '',
                          }),
                        'رجع للفروقات',
                      )
                    }
                  >
                    شيلي الشرح
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </details>
      ) : null}

      {recon.statements.length ? (
        <details className="rounded-xl border border-[#E2E0EE] bg-white p-3">
          <summary className="cursor-pointer text-[13.5px] font-extrabold">
            الكشوف اللي اترفعت ({recon.statements.length})
          </summary>
          <div className="mt-2 divide-y divide-[#E2E0EE]">
            {recon.statements.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[12.5px]"
              >
                <span className="font-bold" data-numeric>
                  {s.code}
                </span>
                <bdi>{s.file_name}</bdi>
                <span data-numeric>
                  {s.date_from} ← {s.date_to}
                </span>
                <span className="text-muted-foreground">
                  {s.lines_added} سطر
                  {s.lines_skipped ? ` · ${s.lines_skipped} متكرر` : ''} ·{' '}
                  {s.uploaded_by_name ?? '—'}
                </span>
                {canEdit ? (
                  confirmDelete === s.id ? (
                    <span className="ms-auto flex gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 border-[#F3A9A3] text-[11.5px] text-[#B3261E]"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => deleteStatementAction({ statementId: s.id }),
                            'اتشال الكشف',
                          )
                        }
                      >
                        شيلي الكشف وسطوره
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-[11.5px]"
                        onClick={() => setConfirmDelete(null)}
                      >
                        رجوع
                      </Button>
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ms-auto h-7 text-[11.5px]"
                      disabled={pending}
                      onClick={() => setConfirmDelete(s.id)}
                    >
                      <Trash2 className="size-3.5" />
                      ملف غلط
                    </Button>
                  )
                ) : null}
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
