/**
 * Reads a bank or wallet statement exported as CSV, in the browser, with no library.
 * Handles UTF-8 (with or without BOM) and Windows-1256 (Arabic Excel), comma / semicolon / tab, quoted cells,
 * Arabic digits, thousands separators, amounts in brackets or with a trailing minus, and day-first dates.
 */

export const MAX_STATEMENT_LINES = 2000;

export type DateOrder = 'dmy' | 'mdy' | 'ymd';

export type StatementMapping = {
  date: string;
  dateOrder: DateOrder;
  /** One signed column (+ in, − out), or two columns: in and out. */
  amount?: string;
  credit?: string;
  debit?: string;
  reference?: string;
  description?: string;
};

export type StatementLine = {
  date: string;
  amount: number;
  reference: string;
  description: string;
  raw: { row: string };
};

export type ParsedTable = { header: string[]; rows: string[][] };

export function decodeStatement(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true })
      .decode(buffer)
      .replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1256').decode(buffer);
  }
}

function splitRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== ''));
}

/** Splits the file and finds the header: the first of the widest rows near the top (banks add a preamble). */
export function parseTable(text: string): ParsedTable {
  const firstLines = text.split(/\r?\n/).slice(0, 20).join('\n');
  const delimiter = [',', ';', '\t']
    .map((d) => [d, firstLines.split(d).length] as const)
    .sort((a, b) => b[1] - a[1])[0]![0];
  const all = splitRows(text, delimiter);
  const filled = (r: string[]) => r.filter((c) => c !== '').length;
  const widest = Math.max(0, ...all.slice(0, 30).map(filled));
  const at = all.findIndex((r) => filled(r) === widest);
  if (at < 0) return { header: [], rows: [] };
  const header = all[at]!.map((h, i) => h || `عمود ${i + 1}`);
  return { header, rows: all.slice(at + 1) };
}

const GUESS: Array<[keyof StatementMapping, RegExp]> = [
  ['date', /date|تاريخ|التاريخ/i],
  ['credit', /credit|deposit|\bin\b|دائن|إيداع|ايداع|وارد/i],
  ['debit', /debit|withdraw|\bout\b|مدين|سحب|صادر/i],
  ['amount', /amount|value|المبلغ|مبلغ|القيمة/i],
  [
    'reference',
    /ref|reference|transaction id|txn|مرجع|رقم العملية|رقم المعاملة/i,
  ],
  ['description', /desc|details|narrative|remarks|بيان|البيان|الوصف|تفاصيل/i],
];

export function guessMapping(header: string[]): StatementMapping {
  const used = new Set<string>();
  const found: Partial<StatementMapping> = {};
  for (const [key, re] of GUESS) {
    const col = header.find((h) => !used.has(h) && re.test(h));
    if (col) {
      (found as Record<string, string>)[key] = col;
      used.add(col);
    }
  }
  const split = Boolean(found.credit && found.debit);
  return {
    date: found.date ?? header[0] ?? '',
    dateOrder: 'dmy',
    amount: split ? undefined : (found.amount ?? found.credit),
    credit: split ? found.credit : undefined,
    debit: split ? found.debit : undefined,
    reference: found.reference,
    description: found.description,
  };
}

/** A saved mapping is used only when every column it names is in this file. */
export function mappingFits(mapping: StatementMapping, header: string[]) {
  const cols = [
    mapping.date,
    mapping.amount,
    mapping.credit,
    mapping.debit,
    mapping.reference,
    mapping.description,
  ].filter(Boolean) as string[];
  return (
    cols.length > 0 &&
    cols.every((c) => header.includes(c)) &&
    Boolean(mapping.amount || (mapping.credit && mapping.debit))
  );
}

const DIGITS: Record<string, string> = {};
'٠١٢٣٤٥٦٧٨٩'.split('').forEach((d, i) => (DIGITS[d] = String(i)));
'۰۱۲۳۴۵۶۷۸۹'.split('').forEach((d, i) => (DIGITS[d] = String(i)));

function latinDigits(s: string) {
  return s.replace(/[٠-٩۰-۹]/g, (d) => DIGITS[d] ?? d);
}

export function parseAmount(input: string | undefined): number | null {
  if (!input) return null;
  let s = latinDigits(input).replace(/٫/g, '.').replace(/\s/g, '');
  // 135,00 (decimal comma, no dot) — otherwise a comma groups thousands.
  if (!s.includes('.') && /,\d{2}\)?-?$/.test(s)) {
    s = s.replace(/,(\d{2}\)?-?)$/, '.$1');
  }
  s = s.replace(/[٬,]/g, '');
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/-$/.test(s)) {
    negative = true;
    s = s.slice(0, -1);
  }
  s = s.replace(/[^0-9.+-]/g, '');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  }
  s = s.replace(/^\+/, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100) / 100;
  return negative ? -n : n;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function iso(y: number, m: number, d: number) {
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  ) {
    return null;
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseDate(input: string | undefined, order: DateOrder) {
  if (!input) return null;
  const s = latinDigits(input).trim();
  let m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/(\d{1,2})[-/. ]([A-Za-z]{3})[A-Za-z]*[-/. ,]+(\d{2,4})/);
  if (m) {
    const month = MONTHS[m[2]!.toLowerCase()];
    return month ? iso(Number(m[3]), month, Number(m[1])) : null;
  }
  m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (!m) return null;
  const [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (order === 'ymd') return null;
  return order === 'dmy' ? iso(y, b, a) : iso(y, a, b);
}

export type ReadResult = {
  lines: StatementLine[];
  skipped: Array<{ row: number; text: string }>;
};

/** Turns rows into lines with the mapping. Rows without a date or an amount (totals, notes) are skipped. */
export function readLines(
  table: ParsedTable,
  mapping: StatementMapping,
): ReadResult {
  const col = (name?: string) => (name ? table.header.indexOf(name) : -1);
  const iDate = col(mapping.date);
  const iAmount = col(mapping.amount);
  const iCredit = col(mapping.credit);
  const iDebit = col(mapping.debit);
  const iRef = col(mapping.reference);
  const iDesc = col(mapping.description);
  const lines: StatementLine[] = [];
  const skipped: ReadResult['skipped'] = [];

  table.rows.forEach((row, n) => {
    const text = row.filter(Boolean).join(' · ').slice(0, 200);
    const date = parseDate(row[iDate], mapping.dateOrder);
    let amount: number | null;
    if (iAmount >= 0) {
      amount = parseAmount(row[iAmount]);
    } else {
      const inn = parseAmount(row[iCredit]);
      const out = parseAmount(row[iDebit]);
      amount =
        inn === null && out === null
          ? null
          : Math.round(((inn ?? 0) - Math.abs(out ?? 0)) * 100) / 100;
    }
    if (!date || amount === null || amount === 0) {
      skipped.push({ row: n + 1, text });
      return;
    }
    lines.push({
      date,
      amount,
      reference: iRef >= 0 ? (row[iRef] ?? '').slice(0, 120) : '',
      description: iDesc >= 0 ? (row[iDesc] ?? '').slice(0, 300) : '',
      raw: { row: text },
    });
  });
  return { lines, skipped };
}
