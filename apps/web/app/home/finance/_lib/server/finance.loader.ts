import 'server-only';

import type { Database, Tables } from '@kit/supabase/database';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import type { PnlChannel, PnlPoint } from '../pnl';

export async function loadFinanceBundle() {
  const client = getSupabaseServerClient();

  const [settleRes, reconRes, entriesRes, balancesRes, wdRes] =
    await Promise.all([
      client
        .from('merchant_settlements' as never)
        .select('*')
        .order('created_at', { ascending: false }),
      client.rpc('recon_open_count', {}),
      client
        .from('ledger_entries')
        .select(
          `id, code, kind, memo, posted_at, posted_by_name,
         orders ( code ), order_returns ( code ),
         ledger_lines ( id, account, debit, credit, merchants ( store_name ), affiliates ( code, name ) )`,
        )
        .order('posted_at', { ascending: false })
        .order('code', { ascending: false })
        .limit(100),
      client.from('ledger_balances').select('*').order('sort_order'),
      client
        .from('affiliate_withdrawals' as never)
        .select('id, status, amount_egp')
        .eq('status', 'pending'),
    ]);

  if (settleRes.error) throw settleRes.error;
  if (entriesRes.error) throw entriesRes.error;
  if (balancesRes.error) throw balancesRes.error;

  const rawSettlements =
    (settleRes.data as unknown as Array<Tables<'merchant_settlements'>>) ?? [];

  // For settlements still to pay: can they be paid now (documents, payout account)?
  const dueMerchantIds = [
    ...new Set(
      rawSettlements
        .filter((s) => s.status === 'due' && !s.legacy && s.merchant_id)
        .map((s) => String(s.merchant_id)),
    ),
  ];
  const [dueMerchantsRes, superRes, financeRes, ...overdueRes] =
    await Promise.all([
      dueMerchantIds.length
        ? client
            .from('merchants')
            .select('id, payout_method, payout_account, payout_account_masked')
            .in('id', dueMerchantIds)
        : Promise.resolve({ data: [] as never[] }),
      client.rpc('is_super_admin'),
      client.rpc('admin_section_access', { p_section: 'finance' }),
      ...dueMerchantIds.map((id) =>
        client.rpc('merchant_docs_overdue', { p_merchant: id }),
      ),
    ]);
  const payoutOf = new Map(
    (
      (dueMerchantsRes.data ?? []) as Array<{
        id: string;
        payout_method: string | null;
        payout_account: string | null;
        payout_account_masked: string | null;
      }>
    ).map((m) => [
      m.id,
      {
        method: m.payout_method,
        account: m.payout_account ?? m.payout_account_masked,
      },
    ]),
  );
  const overdue = new Set(
    dueMerchantIds.filter((_, i) => overdueRes[i]?.data === true),
  );

  const settlements = rawSettlements.map((s) => {
    const live = s.merchant_id ? payoutOf.get(String(s.merchant_id)) : null;
    const isDue = s.status === 'due' && !s.legacy;
    return {
      ...s,
      gross_egp: Number(s.gross_egp),
      fee_egp: Number(s.fee_egp),
      refund_egp: Number(s.refund_egp),
      net_egp: Number(s.net_egp),
      /** Where the money goes: the merchant's account now while due, the one used once paid. */
      pay_method: isDue ? (live?.method ?? null) : s.payout_method,
      pay_account: isDue ? (live?.account ?? null) : s.payout_account,
      held:
        isDue && s.merchant_id && overdue.has(String(s.merchant_id))
          ? ('docs' as const)
          : isDue && !live?.account
            ? ('no_account' as const)
            : null,
    };
  });

  const permissions = {
    canPay: superRes.data === true,
    canPrepare: superRes.data === true || financeRes.data === 'edit',
    /** Record and reverse expenses. */
    canEdit: superRes.data === true || financeRes.data === 'edit',
    /** Reopen a closed month. */
    canReopen: superRes.data === true,
  };

  const journal = (entriesRes.data ?? []).map((e) => {
    const lines = [...(e.ledger_lines ?? [])]
      .sort((a, b) => a.id - b.id)
      .map((l) => ({
        id: l.id,
        account: l.account,
        merchant: l.merchants?.store_name ?? null,
        affiliate: l.affiliates
          ? `${l.affiliates.name} (${l.affiliates.code})`
          : null,
        debit: Number(l.debit),
        credit: Number(l.credit),
      }));
    return {
      id: e.id,
      code: e.code,
      kind: e.kind,
      memo: e.memo,
      posted_at: e.posted_at,
      posted_by_name: e.posted_by_name,
      order_code: e.orders?.code ?? null,
      return_code: e.order_returns?.code ?? null,
      amount: lines.reduce((sum, l) => sum + l.debit, 0),
      lines,
    };
  });

  const balances = (balancesRes.data ?? []).map((b) => ({
    account: String(b.account),
    name_ar: String(b.name_ar),
    kind: String(b.kind),
    merchant: b.merchant_name,
    balance: Number(b.balance_egp ?? 0),
  }));

  const pendingWd =
    (wdRes.data as unknown as Array<{ amount_egp: number }>) ?? [];

  return {
    settlements,
    permissions,
    journal,
    balances,
    counts: {
      dueSettlements: settlements.filter((s) => s.status === 'due' && !s.legacy)
        .length,
      /** Statement lines and our entries that are neither matched nor explained. */
      reconDiff: Number(reconRes.data ?? 0),
      pendingWd: pendingWd.length,
      pendingWdAmount: pendingWd.reduce((a, w) => a + Number(w.amount_egp), 0),
    },
  };
}

export type ExpenseRow = {
  id: string;
  code: string;
  category: string;
  description: string;
  amount_egp: number;
  paid_from: string;
  spent_on: string;
  reference: string | null;
  created_by_name: string | null;
  created_at: string;
  reversed_at: string | null;
  reversed_by_name: string | null;
  reverse_reason: string | null;
  entry_code: string | null;
  reversal_code: string | null;
};

/** The latest expenses and stock purchases, with their ledger entries. */
export async function loadExpenses(limit = 200) {
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('expenses')
    .select(
      'id, code, category, description, amount_egp, paid_from, spent_on, reference, created_by_name, created_at, reversed_at, reversed_by_name, reverse_reason, entry:ledger_entries!expenses_entry_id_fkey ( code ), reversal:ledger_entries!expenses_reversal_entry_id_fkey ( code )',
    )
    .order('spent_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((r): ExpenseRow => ({
    id: r.id,
    code: r.code,
    category: r.category,
    description: r.description,
    amount_egp: Number(r.amount_egp),
    paid_from: r.paid_from,
    spent_on: r.spent_on,
    reference: r.reference,
    created_by_name: r.created_by_name,
    created_at: r.created_at,
    reversed_at: r.reversed_at,
    reversed_by_name: r.reversed_by_name,
    reverse_reason: r.reverse_reason,
    entry_code: r.entry?.code ?? null,
    reversal_code: r.reversal?.code ?? null,
  }));
}

export type ReconAccount = 'instapay' | 'wallet';

export type ReconLine = {
  id: string;
  tx_date: string;
  amount_egp: number;
  reference: string | null;
  description: string | null;
  raw_row: string | null;
  statement_code: string | null;
  match_kind: string | null;
  matched_by_name: string | null;
  entry: { code: string; kind: string } | null;
  explanation: string | null;
  explained_by_name: string | null;
};

export type ReconMovement = {
  entry_id: string;
  code: string;
  kind: string;
  entry_date: string;
  memo: string | null;
  amount_egp: number;
  reference: string;
  note?: string | null;
  noted_by_name?: string | null;
};

/** Everything the reconciliation tab shows for one account. */
export async function loadRecon(account: ReconAccount) {
  const client = getSupabaseServerClient<Database>();
  const lineCols =
    'id, tx_date, amount_egp, reference, description, raw, match_kind, matched_by_name, explanation, explained_by_name, bank_statements ( code ), ledger_entries ( code, kind )';

  const [
    statementsRes,
    formatRes,
    openRes,
    doneRes,
    missingRes,
    notesRes,
    daysRes,
  ] = await Promise.all([
    client
      .from('bank_statements')
      .select(
        'id, code, file_name, date_from, date_to, lines_added, lines_skipped, uploaded_at, uploaded_by_name',
      )
      .eq('account', account)
      .order('uploaded_at', { ascending: false })
      .limit(20),
    client
      .from('statement_formats')
      .select('mapping')
      .eq('account', account)
      .maybeSingle(),
    client
      .from('bank_statement_lines')
      .select(lineCols)
      .eq('account', account)
      .is('matched_entry_id', null)
      .is('explanation', null)
      .order('tx_date', { ascending: false })
      .order('line_no')
      .limit(500),
    client
      .from('bank_statement_lines')
      .select(lineCols)
      .eq('account', account)
      .or('matched_entry_id.not.is.null,explanation.not.is.null')
      .order('tx_date', { ascending: false })
      .order('line_no')
      .limit(150),
    client
      .from('recon_missing_movements')
      .select('entry_id, code, kind, entry_date, memo, amount_egp, reference')
      .eq('account', account)
      .order('entry_date', { ascending: false })
      .limit(500),
    client
      .from('recon_entry_notes')
      .select(
        'entry_id, note, noted_by_name, ledger_entries ( code, kind, entry_date, memo )',
      )
      .eq('account', account)
      .order('noted_at', { ascending: false })
      .limit(100),
    client.rpc('recon_days', { p_account: account }).limit(45),
  ]);

  for (const res of [
    statementsRes,
    formatRes,
    openRes,
    doneRes,
    missingRes,
    notesRes,
    daysRes,
  ]) {
    if (res.error) throw res.error;
  }

  type LineRow = {
    id: string;
    tx_date: string;
    amount_egp: number;
    reference: string | null;
    description: string | null;
    raw: unknown;
    match_kind: string | null;
    matched_by_name: string | null;
    explanation: string | null;
    explained_by_name: string | null;
    bank_statements: { code: string } | null;
    ledger_entries: { code: string; kind: string } | null;
  };
  const toLine = (r: LineRow): ReconLine => ({
    id: r.id,
    tx_date: r.tx_date,
    amount_egp: Number(r.amount_egp),
    reference: r.reference,
    description: r.description,
    raw_row: (r.raw as { row?: string } | null)?.row ?? null,
    statement_code: r.bank_statements?.code ?? null,
    match_kind: r.match_kind,
    matched_by_name: r.matched_by_name,
    entry: r.ledger_entries,
    explanation: r.explanation,
    explained_by_name: r.explained_by_name,
  });

  const open = ((openRes.data ?? []) as unknown as LineRow[]).map(toLine);
  const missing = ((missingRes.data ?? []) as ReconMovement[]).map((m) => ({
    ...m,
    amount_egp: Number(m.amount_egp),
  }));

  // Our entries a line could be matched to by hand: same account and amount, not matched yet.
  const amounts = [...new Set(open.map((l) => l.amount_egp))];
  const candidatesRes = amounts.length
    ? await client
        .from('ledger_cash_movements')
        .select('entry_id, code, kind, entry_date, memo, amount_egp, reference')
        .eq('account', account)
        .in('amount_egp', amounts)
        .order('entry_date', { ascending: false })
        .limit(500)
    : { data: [], error: null };
  if (candidatesRes.error) throw candidatesRes.error;
  const candidateRows = (candidatesRes.data ?? []) as ReconMovement[];
  const takenRes = candidateRows.length
    ? await client
        .from('bank_statement_lines')
        .select('matched_entry_id')
        .in(
          'matched_entry_id',
          candidateRows.map((c) => c.entry_id),
        )
    : { data: [], error: null };
  if (takenRes.error) throw takenRes.error;
  const matchedIds = new Set(
    (takenRes.data ?? []).map((r) => r.matched_entry_id),
  );
  const candidates = candidateRows
    .filter((c) => !matchedIds.has(c.entry_id))
    .map((c) => ({ ...c, amount_egp: Number(c.amount_egp) }));

  type NoteRow = {
    entry_id: string;
    note: string;
    noted_by_name: string | null;
    ledger_entries: {
      code: string;
      kind: string;
      entry_date: string;
      memo: string | null;
    } | null;
  };

  return {
    account,
    statements: statementsRes.data ?? [],
    mapping: (formatRes.data?.mapping ?? null) as Record<string, string> | null,
    open,
    done: ((doneRes.data ?? []) as unknown as LineRow[]).map(toLine),
    missing,
    explainedEntries: ((notesRes.data ?? []) as unknown as NoteRow[]).map(
      (n) => ({
        entry_id: n.entry_id,
        code: n.ledger_entries?.code ?? '',
        kind: n.ledger_entries?.kind ?? '',
        entry_date: n.ledger_entries?.entry_date ?? '',
        memo: n.ledger_entries?.memo ?? null,
        note: n.note,
        noted_by_name: n.noted_by_name,
      }),
    ),
    candidates,
    days: (daysRes.data ?? []).map((d) => ({
      day: d.day,
      statement_in: Number(d.statement_in),
      statement_out: Number(d.statement_out),
      lines: d.lines,
      matched: d.matched,
      explained: d.explained,
      open_lines: d.open_lines,
      open_entries: d.open_entries,
    })),
  };
}

export type ReconData = Awaited<ReturnType<typeof loadRecon>>;

/** P&L totals per month, line and channel for [from, to]. Null when this admin may not see them. */
export async function loadPnl(from: string, to: string) {
  const client = getSupabaseServerClient<Database>();
  const { data, error } = await client.rpc('finance_pnl', {
    p_from: from,
    p_to: to,
  });
  if (error) {
    if (error.message === 'forbidden') return null;
    throw error;
  }
  return (data ?? []).map((r): PnlPoint => ({
    month: r.month,
    line: r.line,
    channel: r.channel as PnlChannel,
    amount: Number(r.amount),
  }));
}

export type PnlDetailRow = {
  ref_type: string;
  ref_id: string;
  ref_code: string;
  label: string | null;
  channel: PnlChannel;
  first_date: string;
  entries: string;
  amount: number;
};

/** The orders (or expenses, subscription payments) behind one number. */
export async function loadPnlDetail(
  from: string,
  to: string,
  lines: string[],
  channel?: PnlChannel,
) {
  const client = getSupabaseServerClient<Database>();
  const { data, error } = await client.rpc('finance_pnl_detail', {
    p_from: from,
    p_to: to,
    p_lines: lines,
    p_channel: channel,
  });
  if (error) {
    if (error.message === 'forbidden') return null;
    throw error;
  }
  return (data ?? []).map((r): PnlDetailRow => ({
    ...r,
    channel: r.channel as PnlChannel,
    amount: Number(r.amount),
  }));
}

async function myAdminName(
  client: ReturnType<typeof getSupabaseServerClient<Database>>,
) {
  const { data } = await client.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return null;
  const { data: row } = await client
    .from('admin_team')
    .select('name')
    .eq('auth_user_id', uid)
    .maybeSingle();
  return row?.name ?? null;
}

/** Everything the printable monthly report shows. Null when this admin may not see finance. */
export async function loadMonthReport(month: string, to: string) {
  const client = getSupabaseServerClient<Database>();
  const points = await loadPnl(month, to);
  if (!points) return null;

  const [balancesRes, cashRes, openRes, statementsRes, nameRes, closes] =
    await Promise.all([
      client.rpc('ledger_balances_at', { p_date: to }),
      client
        .from('ledger_cash_movements')
        .select('kind, account, amount_egp')
        .gte('entry_date', month)
        .lte('entry_date', to)
        .limit(10000),
      client.rpc('recon_open_count', { p_from: month, p_to: to }),
      client
        .from('bank_statements')
        .select('code, account, file_name, date_from, date_to')
        .lte('date_from', to)
        .gte('date_to', month)
        .order('date_from'),
      myAdminName(client),
      loadMonthCloses(),
    ]);
  for (const res of [balancesRes, cashRes, openRes, statementsRes]) {
    if (res.error) throw res.error;
  }

  // Cash in and out of our accounts during the month, by what moved it.
  const cash = new Map<string, { count: number; amount: number }>();
  for (const c of cashRes.data ?? []) {
    const key = String(c.kind);
    const row = cash.get(key) ?? { count: 0, amount: 0 };
    row.count += 1;
    row.amount += Number(c.amount_egp);
    cash.set(key, row);
  }

  return {
    points,
    balances: (balancesRes.data ?? []).map((b) => ({
      account: b.account,
      name_ar: b.name_ar,
      kind: b.kind,
      balance: Number(b.balance_egp),
    })),
    cash: [...cash.entries()].map(([kind, v]) => ({
      kind,
      count: v.count,
      amount: Math.round(v.amount * 100) / 100,
    })),
    openDifferences: Number(openRes.data ?? 0),
    statements: statementsRes.data ?? [],
    preparedBy: nameRes,
    close: closes.find((c) => c.month === month && !c.reopened_at) ?? null,
    generatedAt: new Date().toISOString(),
  };
}

export type MonthReport = NonNullable<
  Awaited<ReturnType<typeof loadMonthReport>>
>;

export type CloseCheck = {
  key: string;
  ok: boolean;
  count?: number;
  amount?: number;
  blocking: boolean;
};

export type MonthCloseRow = {
  id: string;
  month: string;
  closed_at: string;
  closed_by_name: string | null;
  note: string | null;
  checklist: CloseCheck[];
  reopened_at: string | null;
  reopened_by_name: string | null;
  reopen_reason: string | null;
};

/** Every close and reopen, newest first. */
export async function loadMonthCloses() {
  const client = getSupabaseServerClient<Database>();
  const { data, error } = await client
    .from('finance_month_closes')
    .select(
      'id, month, closed_at, closed_by_name, note, checklist, reopened_at, reopened_by_name, reopen_reason',
    )
    .order('closed_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    ...r,
    checklist: (r.checklist ?? []) as unknown as CloseCheck[],
  })) as MonthCloseRow[];
}

/** The month's close (if it is closed) and, while it is open, its checklist as it stands now. */
export async function loadMonthClose(month: string) {
  const client = getSupabaseServerClient<Database>();
  const history = await loadMonthCloses();
  const close =
    history.find((c) => c.month === month && !c.reopened_at) ?? null;
  let checklist: CloseCheck[] = [];
  if (!close) {
    const { data, error } = await client.rpc('finance_close_checklist', {
      p_month: month,
    });
    if (error) throw error;
    checklist = (data ?? []) as unknown as CloseCheck[];
  }
  return { month, close, checklist, history };
}

export type MonthCloseData = Awaited<ReturnType<typeof loadMonthClose>>;
