import { describe, expect, it } from 'vitest';
import { computeTodaySummary } from '../calculations';
import { categorizeTransaction, extractMerchantKey } from '../categorize';
import { detectRecurringChanges, detectRecurringPatterns } from '../recurring';
import { parseBankPdfLines } from '../statementParser';
import type { ConfirmedRecurringItem, FinancialProfile, Transaction } from '../types';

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

  it('extracts employer and lender from Indian NEFT CR / NACH / 3-column PDF lines', () => {
    expect(extractMerchantKey('NEFT CR-HDFC0000123-ACME TECH PVT LTD-9988')).toBe('acme tech pvt ltd');
    expect(extractMerchantKey('NACH-DR-123456-HDFC LTD')).toBe('hdfc ltd');

    const pdfLines = [
      '01/10/2026 01/10/2026 NEFT CR-HDFC0000123-ACME TECH PVT LTD 0.00 1,50,000.00 2,50,000.00',
      '01/11/2026 01/11/2026 NEFT CR-HDFC0000999-ACME TECH PVT LTD 0.00 1,50,000.00 4,00,000.00',
      '10/10/2026 10/10/2026 NACH-1122-HDFC LTD EMI 18,500.00 0.00 2,31,500.00',
      '10/11/2026 10/11/2026 NACH-3344-HDFC LTD EMI 18,500.00 0.00 3,81,500.00',
    ];
    const parsed = parseBankPdfLines(pdfLines, {});
    expect(parsed).toHaveLength(4);
    const detected = detectRecurringPatterns(parsed, [], []);
    expect(detected.some((d) => d.kind === 'salary' && d.amountPaise === 15000000)).toBe(true);
    expect(detected.some((d) => d.kind === 'emi' && d.amountPaise === 1850000)).toBe(true);
  });

  it('detects HDFC PDF balance-inferred credits and end-of-prior-month salary (Oct 31 + Nov 30)', () => {
    const hdfcPdfLines = [
      '30/10/26 UPI-GROCERIES 000111 30/10/26 2,000.00 10,000.00',
      '31/10/26 NEFT-ACME CORP 000222 31/10/26 1,50,000.00 1,60,000.00',
      '30/11/26 NEFT-ACME CORP 000333 30/11/26 1,50,000.00 3,10,000.00',
    ];
    const parsed = parseBankPdfLines(hdfcPdfLines, {});
    expect(parsed[1].type).toBe('credit');
    expect(parsed[2].type).toBe('credit');

    const detected = detectRecurringPatterns(parsed, [], []);
    expect(detected).toHaveLength(1);
    expect(detected[0].kind).toBe('salary');
    expect(detected[0].promptText).toContain('end of each month');

    const zeroIncomeProfile: FinancialProfile = {
      id: 'primary',
      monthlyIncomePaise: 0,
      rentPaise: 0,
      emiObligationsPaise: 0,
      insuranceMonthlyPaise: 0,
      sipCommittedPaise: 0,
      bankBalancePaise: 31000000,
      onboardingCompleted: true,
      isSampleData: false,
    };
    const decToday = computeTodaySummary(zeroIncomeProfile, parsed, new Date(2026, 11, 5));
    expect(decToday.discretionaryBudgetPaise).toBe(15000000);
  });

  it('detects variable utilities within 25% / +-5 days and unrecognized exact-amount monthly debits', () => {
    const txs: Transaction[] = [
      tx('u1', '2026-10-05', 'UPI/JIO FIBER POSTPAID', 'jio fiber postpaid', 99900, 'debit'),
      tx('u2', '2026-11-09', 'UPI/JIO FIBER POSTPAID', 'jio fiber postpaid', 115000, 'debit'),
      tx('g1', '2026-10-12', 'UPI/CULTFIT FITNESS CLUB', 'cultfit fitness club', 249900, 'debit'),
      tx('g2', '2026-11-12', 'UPI/CULTFIT FITNESS CLUB', 'cultfit fitness club', 249900, 'debit'),
    ];

    const detected = detectRecurringPatterns(txs, [], []);
    expect(detected.some((d) => d.kind === 'subscription_utility' && d.merchantKey.includes('jio'))).toBe(true);
    expect(detected.some((d) => d.kind === 'subscription_utility' && d.merchantKey.includes('cultfit'))).toBe(true);
  });

  it('detects variable Credit Card bills, heals ACH/month-tag keys, and classifies NACH SIPs as SIP', () => {
    const txs: Transaction[] = [
      // Variable credit card bill with month tags in legacy merchantKey
      tx('cc1', '2026-10-08', 'UPI-CRED CLUB OCT26', 'cred club oct26', 1840000, 'debit'),
      tx('cc2', '2026-11-12', 'UPI-CRED CLUB NOV26', 'cred club nov26', 2610000, 'debit'),
      // Legacy unstripped ACH D prefix in stored merchantKey
      tx('ach1', '2026-10-05', 'ACH D- BAJAJ FINSERV-112233', 'ach d', 1200000, 'debit'),
      tx('ach2', '2026-11-05', 'ACH D- BAJAJ FINSERV-445566', 'ach d', 1200000, 'debit'),
      // NACH Mutual Fund must be SIP, not EMI
      tx('sip1', '2026-10-10', 'NACH-MUTUAL FUND-HDFC MF', 'mutual fund', 1000000, 'debit'),
      tx('sip2', '2026-11-10', 'NACH-MUTUAL FUND-HDFC MF', 'mutual fund', 1000000, 'debit'),
    ];

    const detected = detectRecurringPatterns(txs, [], []);
    expect(detected.some((d) => d.kind === 'emi' && d.label === 'Credit Card Bill' && d.merchantKey === 'cred club')).toBe(true);
    expect(detected.some((d) => d.kind === 'emi' && d.merchantKey.includes('bajaj finserv'))).toBe(true);
    expect(detected.some((d) => d.kind === 'sip' && d.merchantKey.includes('mutual fund'))).toBe(true);
  });

  it('detects real HDFC multi-date ICCL/Zerodha SIPs, Tata Capital & Yes Bank EMIs, CC AutoPay, Airtel Xstream, and categorizes local vegetable stores as Groceries', () => {
    const mk = (id: string, date: string, desc: string, amt: number, type: 'debit' | 'credit' = 'debit') =>
      tx(id, date, desc, extractMerchantKey(desc), amt, type);

    const txs: Transaction[] = [
      mk('z1', '2026-10-03', 'UPI-AUTOPAY-INDIAN CLEARING CORP-ZERODHA.ICCL7.BRK@VALIDYES-HDFC0000060-624434985099-NOTIFICATION FOR E', 500000),
      mk('z2', '2026-10-14', 'UPI-AUTOPAY-INDIAN CLEARING CORP-ZERODHA.ICCL7.BRK@VALIDYES-HDFC0000060-624557062436-NOTIFICATION FOR E', 500000),
      mk('z3', '2026-11-04', 'UPI-AUTOPAY-INDIAN CLEARING CORP-*************.BRK@VALIDYES-HDFC0000060-665325620170-NOTIFICATION FOR E', 500000),
      mk('z4', '2026-11-18', 'UPI-AUTOPAY-INDIAN CLEARING CORP-*************.BRK@VALIDYES-HDFC0000060-665445797340-NOTIFICATION FOR E', 500000),
      mk('tc1', '2026-10-05', 'ACH D- TATACAPITALHOUSINGFI-TCHHF0639000', 2200000),
      mk('tc2', '2026-11-05', 'ACH D- TATACAPITALHOUSINGFI-TCHHF0639000', 2200000),
      mk('yb1', '2026-10-06', 'ACH D- YES BANK-ENACH4483604061913262471', 850000),
      mk('yb2', '2026-11-06', 'ACH D- YES BANK-ENACH1401307823050263092', 850000),
      mk('cc1', '2026-10-12', 'CC 000489377XXXXXX6416 AUTOPAY SI-MAD', 1950000),
      mk('cc2', '2026-11-12', 'CC 000489377XXXXXX6416 AUTOPAY SI-MAD', 2840000),
      mk('ax1', '2026-10-15', 'UPI-AUTOPAY-AIRTELXSTREAM-AIRTELXSTREAM.PAYU@ICICI-ICIC0DC0099-110760061736-UPI MANDATE', 99900),
      mk('ax2', '2026-11-15', 'UPI-AUTOPAY-AIRTELXSTREAM-**************PAYU@ICICI-ICIC0DC0099-111000432918-UPI MANDATE', 99900),
    ];

    const detected = detectRecurringPatterns(txs, [], []);
    expect(detected.some((d) => d.kind === 'sip' && d.merchantKey.includes('indian clearing') && d.amountPaise === 1000000)).toBe(true);
    expect(detected.some((d) => d.kind === 'emi' && d.merchantKey.includes('tatacapitalhousingfi'))).toBe(true);
    expect(detected.some((d) => d.kind === 'emi' && d.merchantKey.includes('yes bank'))).toBe(true);
    expect(detected.some((d) => d.kind === 'emi' && d.label === 'Credit Card Bill' && d.merchantKey === 'credit card 6416')).toBe(true);
    expect(detected.some((d) => d.kind === 'subscription_utility' && d.merchantKey.includes('airtelxstream'))).toBe(true);

    expect(categorizeTransaction('UPI-RAJNANDINI VEGETABLE-Q519100412@YBL-YESB0YBLUPI-313871839531-SENT USING PAYTM U', 25000, 'debit', {})).toBe('Groceries');
    expect(categorizeTransaction('UPI-VEDANT GENERIC MEDIC-Q377905653@YBL-YESB0YBLUPI-313999680628-SENT USING PAYTM U', 45000, 'debit', {})).toBe('Health & Medical');
  });
});
