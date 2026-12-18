import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

export type AuditEntry = {
  id: number;
  at: string;
  actorName: string;
  actorKind: 'admin' | 'merchant' | 'user' | 'system';
  tableName: string;
  rowId: string | null;
  action: 'insert' | 'update' | 'delete';
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

const LIMIT = 500;

/** Latest audit log entries, newest first. RLS limits this to platform admins. */
export async function loadAuditLog(): Promise<AuditEntry[]> {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('audit_log' as never)
    .select(
      'id, at, actor_name, actor_kind, table_name, row_id, action, before, after',
    )
    .order('at', { ascending: false })
    .limit(LIMIT);

  if (error) throw error;

  const rows = (data as unknown as Array<Record<string, unknown>>) ?? [];

  return rows.map((r) => ({
    id: Number(r.id),
    at: String(r.at),
    actorName: String(r.actor_name),
    actorKind: r.actor_kind as AuditEntry['actorKind'],
    tableName: String(r.table_name),
    rowId: r.row_id == null ? null : String(r.row_id),
    action: r.action as AuditEntry['action'],
    before: (r.before as AuditEntry['before']) ?? null,
    after: (r.after as AuditEntry['after']) ?? null,
  }));
}

/** Entries made today in Cairo, counted on the server so the page renders one number. */
export function countTodayInCairo(entries: AuditEntry[]) {
  const cairoDay = (d: Date) =>
    d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const today = cairoDay(new Date());
  return entries.filter((e) => cairoDay(new Date(e.at)) === today).length;
}
