import { extractMerchantKey } from './categorize';
import { formatINR } from './money';
import type {
  ConfirmedRecurringItem,
  DetectedRecurringItem,
  RecurringChangeAlert,
  RecurringKind,
  Transaction,
} from './types';

function ordinalDay(day: number): string {
  if (day >= 11 && day <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function classifyRecurringKind(
  description: string,
  type: 'debit' | 'credit',
  isNearFixedAmount: boolean,
): { kind: RecurringKind; label: string; isVariableCard?: boolean } | null {
  const text = description.toLowerCase();
  if (type === 'credit') {
    if (/(dividend|intdiv|fnldiv|interest paid)/.test(text)) {
      return null;
    }
    if (/(sal|salary|payroll|neft cr|employer)/.test(text)) {
      return { kind: 'salary', label: 'Salary' };
    }
    return { kind: 'salary', label: 'Salary' };
  }

  // Check specific categories BEFORE generic ACH/NACH/ECS so NACH SIPs & Insurance aren't misclassified as EMIs
  if (/(sip|mutual fund|zerodha|groww|kuvera|coin|nps|iccl|indian clearing|bse star|bse clearing|amc|mf |hdfc mf|sbi mf|icici pru mf|nippon|parag|axis mf|mirae|upstox|angel)/.test(text)) {
    return { kind: 'sip', label: 'SIP / Investment' };
  }
  if (/(lic|hdfc life|icici pru|tata aia|max life|sbi life|star health|niva|care health|hdfc ergo|insurance|policy|acko|bajaj allianz)/.test(text)) {
    return { kind: 'insurance', label: 'Insurance' };
  }
  if (/(cred|dreamplug|sbicard|sbi card|credit card|cc bill|onecard|amex|rbl card|indusind card|scb card|hdfc card|icici card|axis card|autopay si|\bcc\s+\d*x+\d{4}\b)/.test(text)) {
    return { kind: 'emi', label: 'Credit Card Bill', isVariableCard: true };
  }
  if (/(rent|nobroker|landlord|mygate|society|maintenance)/.test(text)) {
    return { kind: 'rent', label: 'Rent' };
  }
  if (/(netflix|spotify|prime|hotstar|youtube|apple|airtel|jio|vi |vodafone|msedcl|mahavitaran|electricity|broadband|mngl|gas|water|billdesk|bbps|bharat bill|tata power|bescom|ketto)/.test(text)) {
    return { kind: 'subscription_utility', label: 'Subscription / Utility' };
  }
  if (/(emi|ecs|nach|enach|ach|hdfc ltd|bajaj finserv|tatacapital|tatacaphous|lic hfl|pnb housing|home loan|car loan|loan|yes bank|icici bank|axis bank|kotak)/.test(text)) {
    return { kind: 'emi', label: 'EMI' };
  }
  // Surface any other monthly recurring debit with consistent amount so nothing is silently missed
  if (isNearFixedAmount) {
    return { kind: 'subscription_utility', label: 'Recurring Obligation' };
  }
  return null;
}

function parseDayOfMonth(dateIso: string): number {
  const parts = dateIso.split('-');
  return parseInt(parts[2] ?? '1', 10) || 1;
}

export function detectRecurringPatterns(
  transactions: Transaction[],
  confirmedItems: ConfirmedRecurringItem[],
  ignoredSignatures: string[],
): DetectedRecurringItem[] {
  const confirmedSigs = new Set(confirmedItems.map((c) => c.signature));
  const ignoredSet = new Set(ignoredSignatures);

  // Group by (type + merchantKey), healing legacy unstripped bank prefixes/month tags from stored txs
  const groups = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    const rawSig = `${tx.type}:${tx.merchantKey}`;
    let key = tx.merchantKey;
    if (
      !confirmedSigs.has(rawSig) &&
      !ignoredSet.has(rawSig) &&
      tx.description &&
      (!key ||
        key === 'unknown' ||
        /^(ach d|ach c|ach dr|nach dr|nach tp|tp ach|ecs dr|ib billpay|autopay|billpay|ft|cc\s+\d)/.test(key) ||
        /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\d{0,4}\b/.test(key))
    ) {
      key = extractMerchantKey(tx.description);
    }
    if (!key || key === 'unknown') continue;
    const sig = `${tx.type}:${key}`;
    const list = groups.get(sig) ?? [];
    list.push(tx);
    groups.set(sig, list);
  }

  const detected: DetectedRecurringItem[] = [];
  let bestSalaryCandidate: DetectedRecurringItem | null = null;

  for (const [sig, txs] of groups.entries()) {
    if (confirmedSigs.has(sig) || ignoredSet.has(sig)) continue;

    // Must be seen in at least 2 different months
    const months = new Set(txs.map((t) => t.date.slice(0, 7)));
    if (months.size < 2) continue;

    const sample = txs[0];

    // Group monthly totals for multi-debit SIPs/EMIs (e.g. weekly Zerodha/ICCL SIPs or split ACH loan tranches)
    const monthTotalsMap = new Map<string, number>();
    for (const t of txs) {
      const m = t.date.slice(0, 7);
      monthTotalsMap.set(m, (monthTotalsMap.get(m) ?? 0) + t.amountPaise);
    }
    const isMultiPerMonth = txs.length > months.size;

    const rawAmounts = txs.map((t) => t.amountPaise).sort((a, b) => a - b);
    const rawMedianAmt = rawAmounts[Math.trunc(rawAmounts.length / 2)];
    if (rawMedianAmt <= 0) continue;

    const isNearFixedAmount = rawAmounts.every((a) => Math.abs(a - rawMedianAmt) * 100 <= rawMedianAmt * 5);
    const classified = classifyRecurringKind(sample.description, sample.type, isNearFixedAmount);
    if (!classified) continue;

    const allowMultiDebitMonth =
      isMultiPerMonth && (classified.kind === 'sip' || classified.kind === 'emi');

    const amounts = allowMultiDebitMonth
      ? Array.from(monthTotalsMap.values()).sort((a, b) => a - b)
      : rawAmounts;
    const medianAmt = amounts[Math.trunc(amounts.length / 2)];
    if (medianAmt <= 0) continue;

    // Check day-of-month consistency (+-7 days for variable cards/utilities, +-5 days otherwise, or all end-of-month 28..31)
    const days = txs.map((t) => parseDayOfMonth(t.date)).sort((a, b) => a - b);
    const medianDay = days[Math.trunc(days.length / 2)];
    const allEndOfMonth = days.every((d) => d >= 28);
    const dayWindow = classified.isVariableCard || classified.kind === 'subscription_utility' ? 7 : 5;
    const daysConsistent =
      allowMultiDebitMonth || allEndOfMonth || days.every((d) => Math.abs(d - medianDay) <= dayWindow);
    if (!daysConsistent) continue;

    const tolerancePct = classified.isVariableCard
      ? 1000
      : classified.kind === 'subscription_utility'
        ? 40
        : classified.kind === 'sip' || classified.kind === 'insurance'
          ? 25
          : 5;
    const amountsConsistent =
      classified.isVariableCard || (allowMultiDebitMonth && classified.kind === 'sip')
        ? true
        : amounts.every((a) => Math.abs(a - medianAmt) * 100 <= medianAmt * tolerancePct);
    if (!amountsConsistent) continue;

    const healedMerchantKey = sig.slice(sig.indexOf(':') + 1);
    const item: DetectedRecurringItem = {
      signature: sig,
      kind: classified.kind,
      label: classified.label,
      merchantKey: healedMerchantKey,
      amountPaise: medianAmt,
      dayOfMonth: medianDay,
      monthsSeen: months.size,
      sampleDescription: sample.description,
      promptText:
        classified.kind === 'salary'
          ? `Looks like your salary: ${formatINR(medianAmt)} around the ${allEndOfMonth ? 'end' : ordinalDay(medianDay)} of each month. Confirm?`
          : `Looks like a recurring ${classified.label}: ${formatINR(medianAmt)} (${healedMerchantKey.toUpperCase()}) around the ${allEndOfMonth ? 'end' : ordinalDay(medianDay)} of each month. Confirm?`,
    };

    if (classified.kind === 'salary') {
      if (!bestSalaryCandidate || item.amountPaise > bestSalaryCandidate.amountPaise) {
        bestSalaryCandidate = item;
      }
    } else {
      detected.push(item);
    }
  }

  if (bestSalaryCandidate) {
    detected.unshift(bestSalaryCandidate);
  }

  return detected;
}

export function detectRecurringChanges(
  transactions: Transaction[],
  confirmedItems: ConfirmedRecurringItem[],
  newlyDetected: DetectedRecurringItem[],
  now: Date = new Date(),
): RecurringChangeAlert[] {
  const alerts: RecurringChangeAlert[] = [];
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentDay = now.getDate();

  for (const conf of confirmedItems) {
    const matching = transactions
      .filter((t) => `${t.type}:${t.merchantKey}` === conf.signature)
      .sort((a, b) => b.date.localeCompare(a.date));

    if (matching.length === 0) continue;
    const latest = matching[0];

    // Amount changed check (> 2% for variable, or != 0 for EMI)
    const diff = Math.abs(latest.amountPaise - conf.amountPaise);
    const changed =
      conf.kind === 'emi' ? diff > 0 : diff * 100 > conf.amountPaise * 2;
    if (changed) {
      alerts.push({
        signature: conf.signature,
        kind: 'amount_changed',
        message: `${conf.name} changed from ${formatINR(conf.amountPaise)} to ${formatINR(latest.amountPaise)} on ${latest.date}.`,
      });
    }

    // Stopped check: past due day + 5 in current month and not seen this month
    const seenThisMonth = matching.some((t) => t.date.startsWith(currentMonthKey));
    if (!seenThisMonth && currentDay > conf.dayOfMonth + 5) {
      alerts.push({
        signature: conf.signature,
        kind: 'stopped',
        message: `Expected ${conf.name} (${formatINR(conf.amountPaise)} around the ${ordinalDay(conf.dayOfMonth)}) has not appeared this month.`,
      });
    }
  }

  for (const d of newlyDetected) {
    if (d.kind !== 'salary') {
      alerts.push({
        signature: d.signature,
        kind: 'new_recurring',
        message: `New recurring ${d.label} detected: ${d.merchantKey.toUpperCase()} (${formatINR(d.amountPaise)}/mo).`,
      });
    }
  }

  return alerts;
}
