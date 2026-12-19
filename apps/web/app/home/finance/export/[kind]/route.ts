import type { NextRequest } from 'next/server';

import type { Database } from '@kit/supabase/database';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { cairoToday, monthStart } from '../../_lib/pnl';
import {
  buildExport,
  EXPORTS,
  type ExportKind,
  toCsv,
} from '../../_lib/server/finance-export';

/** A month of finance data as CSV: /home/finance/export/ledger?m=2026-12 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ kind: string }> },
) {
  const { kind } = await params;
  if (!(kind in EXPORTS)) {
    return new Response('Not found', { status: 404 });
  }
  const m = request.nextUrl.searchParams.get('m') ?? '';
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m)
    ? `${m}-01`
    : monthStart(cairoToday());

  // Finance viewers only; the export is written to the activity log.
  const client = getSupabaseServerClient<Database>();
  const { error } = await client.rpc('admin_log_finance_export', {
    p_what: kind,
    p_period: month.slice(0, 7),
  });
  if (error) {
    return new Response('Forbidden', { status: 403 });
  }

  const { header, rows } = await buildExport(kind as ExportKind, month);
  const name = `bayya3een-${kind}-${month.slice(0, 7)}.csv`;
  return new Response(toCsv(header, rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  });
}
