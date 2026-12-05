import type { AssetItem, FinancialProfile, GoalItem, LoanItem, Transaction } from './types';

export function createSampleDataset(now: Date = new Date()): {
  profile: FinancialProfile;
  loans: LoanItem[];
  assets: AssetItem[];
  transactions: Transaction[];
  goals: GoalItem[];
} {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const dToday = String(now.getDate()).padStart(2, '0');
  const dPrev1 = String(Math.max(1, now.getDate() - 2)).padStart(2, '0');

  const profile: FinancialProfile = {
    id: 'primary',
    monthlyIncomePaise: 10000000, // ₹1,00,000 generic sample
    rentPaise: 2000000, // ₹20,000
    emiObligationsPaise: 1500000, // ₹15,000
    insuranceMonthlyPaise: 250000, // ₹2,500
    sipCommittedPaise: 1500000, // ₹15,000
    bankBalancePaise: 25000000, // ₹2,50,000
    onboardingCompleted: true,
    isSampleData: true,
  };

  const loans: LoanItem[] = [
    {
      id: 'sample-loan-1',
      name: 'Sample Home Loan',
      outstandingPaise: 100000000, // ₹10,00,000
      annualRateBps: 850,
      emiPaise: 1500000,
    },
  ];

  const assets: AssetItem[] = [
    {
      id: 'sample-asset-1',
      name: 'Savings Account',
      type: 'bank',
      valuePaise: 25000000,
      liquidity: 'liquid',
    },
    {
      id: 'sample-asset-2',
      name: 'Index Mutual Fund',
      type: 'mutual_fund',
      valuePaise: 20000000,
      liquidity: 'semi_liquid',
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'sample-1',
      date: `${y}-${m}-${dToday}`,
      description: 'UPI/SAMPLE/SWIGGY',
      merchantKey: 'swiggy',
      amountPaise: 35000,
      type: 'debit',
      balancePaise: 24965000,
      category: 'Food & Dining',
      source: 'generic',
    },
    {
      id: 'sample-2',
      date: `${y}-${m}-${dToday}`,
      description: 'UPI/SAMPLE/TEA STALL/demo@okicici',
      merchantKey: 'tea stall',
      amountPaise: 3000,
      type: 'debit',
      balancePaise: 24962000,
      category: 'Small and Habit',
      source: 'generic',
    },
    {
      id: 'sample-3',
      date: `${y}-${m}-${dPrev1}`,
      description: 'UPI/SAMPLE/LOCAL STORE/store@ybl',
      merchantKey: 'local store',
      amountPaise: 75000,
      type: 'debit',
      balancePaise: 25037000,
      category: 'Uncategorized',
      source: 'generic',
    },
  ];

  const target8m = new Date(now.getFullYear(), now.getMonth() + 8, 1);
  const target8mIso = `${target8m.getFullYear()}-${String(target8m.getMonth() + 1).padStart(2, '0')}-01`;

  const goals: GoalItem[] = [
    {
      id: 'sample-goal-1',
      name: 'Flat Interiors',
      targetAmountPaise: 50000000, // ₹5,00,000
      targetDate: target8mIso,
      priority: 'high',
      savedSoFarPaise: 10000000, // ₹1,00,000
      bufferPercent: 10, // 10% buffer => ₹5,50,000 effective target
      committedMonthlyPaise: 2000000, // ₹20,000/mo
    },
  ];

  return { profile, loans, assets, transactions, goals };
}
