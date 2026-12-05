import { categorizeTransaction, extractMerchantKey } from './categorize';
import { rupeesToPaise } from './money';
import type { Category, Transaction } from './types';

export type BankFormat = 'hdfc' | 'icici' | 'sbi' | 'axis' | 'generic';

export interface ColumnMapping {
  dateIndex: number;
  descriptionIndex: number;
  debitIndex: number;
  creditIndex: number;
  amountIndex?: number;
  typeIndex?: number;
  balanceIndex?: number;
}

export interface StatementParseResult {
  detectedFormat: BankFormat;
  transactions: Transaction[];
  needsColumnMapping: boolean;
  headers: string[];
  sampleRows: string[][];
}

export function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

export function parseIndianDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(s);
  if (m) {
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  // DD-MMM-YYYY or DD MMM YYYY
  m = /^(\d{1,2})[-\s/]([a-zA-Z]{3})[-\s/](\d{2,4})$/.exec(s);
  if (m) {
    const monthNum = MONTHS[m[2].toLowerCase()];
    if (!monthNum) return null;
    const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yyyy}-${String(monthNum).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }

  return null;
}

export function detectBankFormat(headers: string[]): BankFormat {
  const joined = headers.map((h) => h.toLowerCase()).join(' | ');
  if (joined.includes('narration') && joined.includes('withdrawal amt')) return 'hdfc';
  if (joined.includes('transaction remarks') && joined.includes('withdrawal amount')) return 'icici';
  if (joined.includes('txn date') && joined.includes('description')) return 'sbi';
  if (joined.includes('tran date') && joined.includes('particulars')) return 'axis';
  return 'generic';
}

export function autoMapColumns(headers: string[]): ColumnMapping | null {
  const norm = headers.map((h) => h.toLowerCase().trim());
  const dateIndex = norm.findIndex((h) => h.includes('date') && !h.includes('value'));
  const fallbackDate = dateIndex >= 0 ? dateIndex : norm.findIndex((h) => h.includes('date'));
  const descriptionIndex = norm.findIndex((h) =>
    ['narration', 'description', 'particular', 'remark', 'detail'].some((k) => h.includes(k)),
  );
  const debitIndex = norm.findIndex((h) =>
    ['withdrawal', 'debit', 'dr'].some((k) => h.includes(k)) && !h.includes('dr/cr'),
  );
  const creditIndex = norm.findIndex((h) =>
    ['deposit', 'credit', 'cr'].some((k) => h.includes(k)) && !h.includes('dr/cr'),
  );
  const amountIndex = norm.findIndex((h) => h === 'amount' || h.includes('txn amount'));
  const typeIndex = norm.findIndex((h) => h.includes('dr/cr') || h === 'type');
  const balanceIndex = norm.findIndex((h) => h.includes('balance'));

  if (fallbackDate < 0 || descriptionIndex < 0) return null;
  if (debitIndex < 0 && creditIndex < 0 && amountIndex < 0) return null;

  return {
    dateIndex: fallbackDate,
    descriptionIndex,
    debitIndex,
    creditIndex,
    amountIndex: amountIndex >= 0 ? amountIndex : undefined,
    typeIndex: typeIndex >= 0 ? typeIndex : undefined,
    balanceIndex: balanceIndex >= 0 ? balanceIndex : undefined,
  };
}

function buildTxId(date: string, description: string, amountPaise: number, type: string, idx: number): string {
  const slug = description.slice(0, 16).replace(/[^a-zA-Z0-9]/g, '');
  return `tx_${date}_${type}_${amountPaise}_${slug}_${idx}`;
}

export function parseStatementRows(
  rows: string[][],
  learnedRules: Record<string, Category>,
  explicitMapping?: ColumnMapping,
): StatementParseResult {
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) {
    return { detectedFormat: 'generic', transactions: [], needsColumnMapping: false, headers: [], sampleRows: [] };
  }

  let headerIdx = -1;
  let mapping: ColumnMapping | null = explicitMapping ?? null;

  if (!explicitMapping) {
    for (let i = 0; i < Math.min(40, nonEmpty.length); i++) {
      const m = autoMapColumns(nonEmpty[i]);
      if (m) {
        headerIdx = i;
        mapping = m;
        break;
      }
    }
  } else {
    headerIdx = 0;
  }

  if (!mapping || headerIdx < 0) {
    return {
      detectedFormat: 'generic',
      transactions: [],
      needsColumnMapping: true,
      headers: nonEmpty[0],
      sampleRows: nonEmpty.slice(1, 5),
    };
  }

  const headers = nonEmpty[headerIdx];
  const format = detectBankFormat(headers);
  const transactions: Transaction[] = [];

  for (let i = headerIdx + 1; i < nonEmpty.length; i++) {
    const row = nonEmpty[i];
    const dateIso = parseIndianDate(row[mapping.dateIndex] ?? '');
    if (!dateIso) continue;

    const description = (row[mapping.descriptionIndex] ?? '').trim() || 'Bank Transaction';
    const debitPaise = mapping.debitIndex >= 0 ? Math.abs(rupeesToPaise(row[mapping.debitIndex] ?? '')) : 0;
    const creditPaise = mapping.creditIndex >= 0 ? Math.abs(rupeesToPaise(row[mapping.creditIndex] ?? '')) : 0;

    let amountPaise = 0;
    let type: 'debit' | 'credit' = 'debit';

    if (debitPaise > 0) {
      amountPaise = debitPaise;
      type = 'debit';
    } else if (creditPaise > 0) {
      amountPaise = creditPaise;
      type = 'credit';
    } else if (mapping.amountIndex !== undefined) {
      amountPaise = Math.abs(rupeesToPaise(row[mapping.amountIndex] ?? ''));
      const typeHint = (mapping.typeIndex !== undefined ? row[mapping.typeIndex] ?? '' : '').toLowerCase();
      type = typeHint.includes('cr') ? 'credit' : 'debit';
    }

    if (amountPaise <= 0) continue;

    const balancePaise =
      mapping.balanceIndex !== undefined && row[mapping.balanceIndex]
        ? rupeesToPaise(row[mapping.balanceIndex])
        : null;

    const merchantKey = extractMerchantKey(description);
    const category = categorizeTransaction(description, amountPaise, type, learnedRules);

    transactions.push({
      id: buildTxId(dateIso, description, amountPaise, type, i),
      date: dateIso,
      description,
      merchantKey,
      amountPaise,
      type,
      balancePaise,
      category,
      source: format,
    });
  }

  return {
    detectedFormat: format,
    transactions,
    needsColumnMapping: false,
    headers,
    sampleRows: nonEmpty.slice(headerIdx + 1, headerIdx + 5),
  };
}

export function parseStatementCsv(
  csvText: string,
  learnedRules: Record<string, Category>,
  explicitMapping?: ColumnMapping,
): StatementParseResult {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const rows = lines.map(splitCsvLine);
  return parseStatementRows(rows, learnedRules, explicitMapping);
}

/**
 * Parse extracted PDF text lines from Indian bank statements (HDFC, ICICI, SBI, Axis).
 * Expects lines containing a date, description, amount(s), and optional closing balance.
 */
export function parseBankPdfLines(
  lines: string[],
  learnedRules: Record<string, Category>,
): Transaction[] {
  const transactions: Transaction[] = [];
  const datePrefixPattern =
    /^(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3}[-\s]\d{2,4})\s+(.+)$/;
  const moneyTokenPattern = /[\d,]+\.\d{2}/g;

  for (let i = 0; i < lines.length; i++) {
    const clean = lines[i].replace(/\s+/g, ' ').trim();
    const dateMatch = datePrefixPattern.exec(clean);
    if (!dateMatch) continue;

    const dateIso = parseIndianDate(dateMatch[1]);
    if (!dateIso) continue;

    const rest = dateMatch[2];
    const amounts = Array.from(rest.matchAll(moneyTokenPattern));
    if (amounts.length === 0) continue;

    // Strip optional trailing balance if 2+ numeric columns exist (e.g. [Debit, Credit, Balance] or [Amount, Balance])
    const firstAmtIdx = amounts[0].index ?? rest.length;
    const description = rest
      .slice(0, firstAmtIdx)
      .trim()
      .replace(/^(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3}[-\s]\d{2,4})\s+/, '')
      .replace(/\s+(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})$/, '')
      .trim();
    if (!description) continue;

    const parsedNums = amounts.map((m) => Math.abs(rupeesToPaise(m[0])));
    let amountPaise = 0;
    let balancePaise: number | null = null;
    if (parsedNums.length >= 3) {
      const debit = parsedNums[0];
      const credit = parsedNums[1];
      amountPaise = debit > 0 ? debit : credit;
      balancePaise = parsedNums[parsedNums.length - 1];
    } else if (parsedNums.length === 2) {
      amountPaise = parsedNums[0] > 0 ? parsedNums[0] : parsedNums[1];
      balancePaise = parsedNums[1];
    } else {
      amountPaise = parsedNums[0];
    }
    if (amountPaise <= 0) continue;

    const hintMatch = /\b(CR|DR)\b/i.exec(rest.slice(firstAmtIdx));
    const hint = (hintMatch?.[1] ?? '').toLowerCase();
    const isCreditFrom3Col = parsedNums.length >= 3 && parsedNums[0] === 0 && parsedNums[1] > 0;
    const prevBal = transactions.length > 0 ? transactions[transactions.length - 1].balancePaise : null;
    const isCreditFromBalance =
      prevBal !== null && balancePaise !== null && balancePaise - prevBal === amountPaise;
    const isDebitFromBalance =
      prevBal !== null && balancePaise !== null && prevBal - balancePaise === amountPaise;

    const type: 'debit' | 'credit' =
      hint === 'cr' ||
      isCreditFrom3Col ||
      isCreditFromBalance ||
      (!isDebitFromBalance && /salary|neft cr|payroll|interest|refund/i.test(description))
        ? 'credit'
        : 'debit';

    transactions.push({
      id: buildTxId(dateIso, description, amountPaise, type, i),
      date: dateIso,
      description,
      merchantKey: extractMerchantKey(description),
      amountPaise,
      type,
      balancePaise,
      category: categorizeTransaction(description, amountPaise, type, learnedRules),
      source: 'generic',
    });
  }

  return transactions;
}
