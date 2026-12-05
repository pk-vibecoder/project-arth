import { describe, expect, it } from 'vitest';
import {
  computePositionSummary,
  computeSpendSummary,
  computeTodaySummary,
} from '../calculations';
import { categorizeTransaction, extractMerchantKey } from '../categorize';
import { formatCompactINR, formatINR, rupeesToPaise } from '../money';
import { parseBankPdfLines, parseStatementCsv } from '../statementParser';
import type { AssetItem, FinancialProfile, LoanItem, Transaction } from '../types';

describe('money integer-paise utilities', () => {
  it('converts rupees strings to integer paise without floating point drift', () => {
    expect(rupeesToPaise('1,25,000')).toBe(12500000);
    expect(rupeesToPaise('₹485.50')).toBe(48550);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('-250.05')).toBe(-25005);
  });

  it('formats Indian number grouping cleanly', () => {
    expect(formatINR(12500000)).toBe('₹1,25,000');
    expect(formatINR(180000000)).toBe('₹18,00,000');
    expect(formatINR(48550, true)).toBe('₹485.50');
    expect(formatINR(-150000)).toBe('-₹1,500');
    expect(formatCompactINR(1160000000)).toBe('₹1.1Cr');
  });
});

describe('categorization engine', () => {
  it('categorizes known merchants, UPI < ₹100 to Small and Habit, and remembers learned rules', () => {
    const learned: Record<string, 'Groceries'> = { 'ramesh kirana': 'Groceries' };

    expect(
      categorizeTransaction('UPI/1234/DR/SWIGGY/swiggy@ybl', 45000, 'debit', learned),
    ).toBe('Food & Dining');

    // UPI < ₹100 (10000 paise) to an individual => Small and Habit
    expect(
      categorizeTransaction('UPI/9988/DR/SURESH/suresh@okicici', 4500, 'debit', learned),
    ).toBe('Small and Habit');

    // UPI >= ₹100 to unknown individual => Uncategorized
    expect(
      categorizeTransaction('UPI/9988/DR/SURESH/suresh@okicici', 25000, 'debit', learned),
    ).toBe('Uncategorized');

    // Learned rule overrides unknown
    expect(
      categorizeTransaction('UPI/5511/DR/RAMESH KIRANA/ramesh@ybl', 32000, 'debit', learned),
    ).toBe('Groceries');

    expect(extractMerchantKey('UPI/43401122/DR/SWIGGY/YESB/swiggy@ybl')).toBe('swiggy');
  });
});

describe('Today, Position, and Spend calculations', () => {
  const profile: FinancialProfile = {
    id: 'primary',
    monthlyIncomePaise: 15000000, // ₹1,50,000
    rentPaise: 2500000, // ₹25,000
    emiObligationsPaise: 2000000, // ₹20,000
    insuranceMonthlyPaise: 500000, // ₹5,000
    sipCommittedPaise: 2500000, // ₹25,000
    bankBalancePaise: 30000000, // ₹3,00,000
    onboardingCompleted: true,
    isSampleData: false,
  };

  it('computes Safe-to-Spend today using integer paise division', () => {
    // Discretionary = 150000 - (25000 + 20000 + 5000) - 25000 = ₹75,000 (7500000 paise)
    // Date = 2026-12-22 => days in Dec = 31 => daysLeft = 10
    // Spent so far = ₹15,000 (1500000 paise)
    // Remaining = 60,00,000 paise / 10 days = ₹6,000/day (600000 paise)
    const now = new Date(2026, 11, 22);
    const txs: Transaction[] = [
      {
        id: 't1',
        date: '2026-12-10',
        description: 'Swiggy',
        merchantKey: 'swiggy',
        amountPaise: 1500000,
        type: 'debit',
        balancePaise: null,
        category: 'Food & Dining',
        source: 'manual',
      },
    ];
    const today = computeTodaySummary(profile, txs, now);
    expect(today.daysLeftInMonth).toBe(10);
    expect(today.safeToSpendTodayPaise).toBe(600000);
    expect(today.status).toBe('on_track');
  });

  it('computes Position net worth and emergency fund months', () => {
    const loans: LoanItem[] = [
      { id: 'l1', name: 'Home Loan', outstandingPaise: 180000000, annualRateBps: 850, emiPaise: 2000000 },
    ];
    const assets: AssetItem[] = [
      { id: 'a1', name: 'Savings', type: 'bank', valuePaise: 30000000, liquidity: 'liquid' },
      { id: 'a2', name: 'Property', type: 'property', valuePaise: 300000000, liquidity: 'locked' },
    ];
    const pos = computePositionSummary(profile, loans, assets, [], new Date(2026, 11, 5));
    expect(pos.totalAssetsPaise).toBe(330000000);
    expect(pos.totalLiabilitiesPaise).toBe(180000000);
    expect(pos.netWorthPaise).toBe(150000000);
    expect(pos.liquidAssetsPaise).toBe(30000000);
    expect(pos.emergencyMonthsTenths).toBeGreaterThan(0);
  });

  it('computes Spend breakdown and uncategorized queue', () => {
    const txs: Transaction[] = [
      {
        id: 's1',
        date: '2026-12-05',
        description: 'UPI-UNKNOWN',
        merchantKey: 'unknown',
        amountPaise: 50000,
        type: 'debit',
        balancePaise: null,
        category: 'Uncategorized',
        source: 'hdfc',
      },
      {
        id: 's2',
        date: '2026-12-04',
        description: 'Zomato',
        merchantKey: 'zomato',
        amountPaise: 80000,
        type: 'debit',
        balancePaise: null,
        category: 'Food & Dining',
        source: 'hdfc',
      },
    ];
    const spend = computeSpendSummary(txs, new Date(2026, 11, 5), '2026-12');
    expect(spend.totalSpentPaise).toBe(130000);
    expect(spend.uncategorizedQueue).toHaveLength(1);
    expect(spend.topMerchants[0].merchantKey).toBe('zomato');
  });
});

describe('Statement CSV and PDF parsers', () => {
  it('parses HDFC and Axis CSV formats accurately', () => {
    const hdfcCsv = [
      'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
      '05/12/26,UPI/1234/DR/ZOMATO/zomato@ybl,001,05/12/26,450.00,,49550.00',
      '01/12/26,NEFT CR SALARY,002,01/12/26,,150000.00,200000.00',
    ].join('\n');

    const res = parseStatementCsv(hdfcCsv, {});
    expect(res.detectedFormat).toBe('hdfc');
    expect(res.transactions).toHaveLength(2);
    expect(res.transactions[0].amountPaise).toBe(45000);
    expect(res.transactions[0].category).toBe('Food & Dining');
    expect(res.transactions[1].type).toBe('credit');

    const axisCsv = [
      'Tran Date,Chq No,Particulars,Debit,Credit,Balance',
      '04-12-2026,,UPI/9911/SHELL FUEL/shell@okaxis,1200.00,,48350.00',
    ].join('\n');
    const axisRes = parseStatementCsv(axisCsv, {});
    expect(axisRes.detectedFormat).toBe('axis');
    expect(axisRes.transactions[0].category).toBe('Transport & Fuel');
  });

  it('triggers generic column mapper when headers are non-standard', () => {
    const weirdCsv = 'ColA,ColB,ColC\n05/12/2026,Something,200.00';
    const res = parseStatementCsv(weirdCsv, {});
    expect(res.needsColumnMapping).toBe(true);
    expect(res.headers).toEqual(['ColA', 'ColB', 'ColC']);
  });

  it('parses extracted PDF statement lines', () => {
    const lines = [
      '05/12/2026 UPI/4455/BLINKIT/blinkit@ybl 899.00 45101.00 DR',
      '01/12/2026 NEFT CR EMPLOYER SALARY 150000.00 195000.00 CR',
    ];
    const txs = parseBankPdfLines(lines, {});
    expect(txs).toHaveLength(2);
    expect(txs[0].category).toBe('Groceries');
    expect(txs[1].type).toBe('credit');
  });
});
