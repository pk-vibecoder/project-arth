import { describe, expect, it } from 'vitest';
import { detectRecurringChanges, detectRecurringPatterns } from '../recurring';
import type { ConfirmedRecurringItem, Transaction } from '../types';

function tx(
  id: string,
  date: string,
  description: string,
  merchantKey: string,
  amountPaise: number,
  type: 'debit' | 'credit',
): Transaction {
  return {
    id,
    date,
    description,
    merchantKey,
    amountPaise,
    type,
    balancePaise: null,
    category: type === 'credit' ? 'Income' : 'Other',
    source: 'hdfc',
  };
}

describe('Recurring income & obligations detection', () => {
  it('detects salary and EMI across 2+ months, and never flags 1-month items or one-off large credits', () => {
    const txs: Transaction[] = [
      // Salary in Oct & Nov (~1st of month)
      tx('s1', '2026-10-01', 'NEFT CR SALARY ACME CORP', 'salary acme corp', 15000000, 'credit'),
      tx('s2', '2026-11-02', 'NEFT CR SALARY ACME CORP', 'salary acme corp', 15000000, 'credit'),
      // One-off large credit (bonus/refund) in Nov only => must NOT be flagged as salary
      tx('b1', '2026-11-18', 'NEFT CR TAX REFUND', 'tax refund', 30000000, 'credit'),
      // Exact EMI across 2 months
      tx('e1', '2026-10-10', 'NACH EMI HDFC LTD', 'hdfc ltd', 1850000, 'debit'),
      tx('e2', '2026-11-10', 'NACH EMI HDFC LTD', 'hdfc ltd', 1850000, 'debit'),
      // Subscription seen in only 1 month => must NOT be flagged
      tx('u1', '2026-11-15', 'UPI/NETFLIX', 'netflix', 64900, 'debit'),
    ];

    const detected = detectRecurringPatterns(txs, [], []);
    expect(detected).toHaveLength(2);
    expect(detected[0].kind).toBe('salary');
    expect(detected[0].amountPaise).toBe(15000000);
    expect(detected[1].kind).toBe('emi');
    expect(detected[1].amountPaise).toBe(1850000);
    expect(detected.some((d) => d.merchantKey === 'tax refund')).toBe(false);
    expect(detected.some((d) => d.merchantKey === 'netflix')).toBe(false);
  });

  it('remembers confirmed & ignored items and raises change/stopped alerts', () => {
    const confirmed: ConfirmedRecurringItem[] = [
      {
        signature: 'credit:salary acme corp',
        kind: 'salary',
        name: 'SALARY ACME CORP',
        amountPaise: 15000000,
        dayOfMonth: 1,
      },
      {
        signature: 'debit:hdfc ltd',
        kind: 'emi',
        name: 'HDFC LTD',
        amountPaise: 1850000,
        dayOfMonth: 5,
      },
    ];

    const txs: Transaction[] = [
      // Salary increased in Dec
      tx('s3', '2026-12-01', 'NEFT CR SALARY ACME CORP', 'salary acme corp', 16000000, 'credit'),
      // EMI from Nov only (missing on Dec 15 => past day 5 + 5)
      tx('e2', '2026-11-05', 'NACH EMI HDFC LTD', 'hdfc ltd', 1850000, 'debit'),
    ];

    // Confirmed items must not be re-detected
    const detected = detectRecurringPatterns(txs, confirmed, []);
    expect(detected).toHaveLength(0);

    const alerts = detectRecurringChanges(txs, confirmed, detected, new Date(2026, 11, 15));
    expect(alerts.some((a) => a.kind === 'amount_changed')).toBe(true);
    expect(alerts.some((a) => a.kind === 'stopped')).toBe(true);
  });
});
