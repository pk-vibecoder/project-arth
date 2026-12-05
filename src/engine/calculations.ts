import { sumUpcomingBillsForMonth } from './recovery';
import type {
  FinancialProfile,
  LoanItem,
  AssetItem,
  PositionSummary,
  RecoveryChoice,
  SpendSummary,
  TodayStatus,
  TodaySummary,
  Transaction,
  Category,
  UpcomingBill,
} from './types';

const FIXED_OR_SAVING_CATEGORIES = new Set<Category>([
  'Rent & Housing',
  'EMI & Debt',
  'Investments & SIP',
]);

export function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

export function toMonthKey(dateIso: string): string {
  return dateIso.slice(0, 7);
}

export function computeTodaySummary(
  profile: FinancialProfile,
  transactions: Transaction[],
  now: Date = new Date(),
  goalContributionMonthlyPaise: number = 0,
  upcomingBills: UpcomingBill[] = [],
  recoveryChoice: RecoveryChoice | null = null,
): TodaySummary {
  const year = now.getFullYear();
  const month0 = now.getMonth();
  const totalDays = getDaysInMonth(year, month0);
  const currentDay = now.getDate();
  const daysLeftInMonth = Math.max(1, totalDays - currentDay + 1);

  const monthKey = `${year}-${String(month0 + 1).padStart(2, '0')}`;
  const todayIso = `${monthKey}-${String(currentDay).padStart(2, '0')}`;

  const fixedObligationsPaise =
    profile.rentPaise + profile.emiObligationsPaise + profile.insuranceMonthlyPaise;
  const committedSavingsPaise = profile.sipCommittedPaise;
  const upcomingBillsThisMonthPaise = sumUpcomingBillsForMonth(upcomingBills, monthKey);

  // Expected income this month: profile baseline, or credits this month, or last-day-of-prior-month salary
  const loggedCreditsThisMonth = transactions
    .filter((t) => t.type === 'credit' && t.date.startsWith(monthKey))
    .reduce((acc, t) => acc + t.amountPaise, 0);

  const prevMonthEnd = new Date(year, month0, 0);
  const prevMonthKey = `${prevMonthEnd.getFullYear()}-${String(prevMonthEnd.getMonth() + 1).padStart(2, '0')}`;
  const prevMonthEndCredits = transactions
    .filter((t) => {
      if (t.type !== 'credit' || !t.date.startsWith(prevMonthKey)) return false;
      const day = parseInt(t.date.slice(8, 10), 10);
      return day >= 28;
    })
    .reduce((acc, t) => acc + t.amountPaise, 0);

  const expectedIncomePaise =
    profile.monthlyIncomePaise > 0
      ? profile.monthlyIncomePaise
      : loggedCreditsThisMonth > 0
        ? loggedCreditsThisMonth
        : prevMonthEndCredits;

  const discretionaryBudgetPaise = Math.max(
    0,
    expectedIncomePaise -
      fixedObligationsPaise -
      committedSavingsPaise -
      goalContributionMonthlyPaise -
      upcomingBillsThisMonthPaise,
  );

  // Variable / discretionary spend so far this month (avoid double-counting fixed obligations/SIPs)
  const spentSoFarPaise = transactions
    .filter(
      (t) =>
        t.type === 'debit' &&
        t.date.startsWith(monthKey) &&
        !FIXED_OR_SAVING_CATEGORIES.has(t.category),
    )
    .reduce((acc, t) => acc + t.amountPaise, 0);

  let effectiveGoalContributionPaise = goalContributionMonthlyPaise;
  let recoveryModeLabel: string | null = null;
  const activeRecovery =
    recoveryChoice && recoveryChoice.monthKey === monthKey ? recoveryChoice : null;

  if (activeRecovery) {
    const dayNum = Math.min(
      activeRecovery.totalDaysInPlan,
      Math.max(1, currentDay - activeRecovery.acceptedAtDay + 1),
    );
    recoveryModeLabel = `Recovery mode: day ${dayNum} of ${activeRecovery.totalDaysInPlan}`;
    if (activeRecovery.mode === 'reduce_goal') {
      effectiveGoalContributionPaise = Math.max(
        0,
        goalContributionMonthlyPaise - activeRecovery.overspendPaise,
      );
    }
  }

  const remainingBudgetPaise =
    expectedIncomePaise -
    fixedObligationsPaise -
    committedSavingsPaise -
    effectiveGoalContributionPaise -
    upcomingBillsThisMonthPaise -
    spentSoFarPaise;

  let safeToSpendTodayPaise =
    remainingBudgetPaise <= 0 ? 0 : Math.trunc(remainingBudgetPaise / daysLeftInMonth);

  const dailyBaselinePaise =
    discretionaryBudgetPaise <= 0 ? 0 : Math.trunc(discretionaryBudgetPaise / totalDays);

  if (activeRecovery && activeRecovery.mode !== 'reduce_goal') {
    const trim = Math.trunc((activeRecovery.overspendPaise + daysLeftInMonth - 1) / daysLeftInMonth);
    const recoveredLimit = Math.max(0, dailyBaselinePaise - trim);
    safeToSpendTodayPaise = Math.min(safeToSpendTodayPaise, recoveredLimit);
  }

  const goalAllocationTodayPaise =
    effectiveGoalContributionPaise <= 0 ? 0 : Math.trunc(effectiveGoalContributionPaise / totalDays);

  const progressPercent =
    discretionaryBudgetPaise <= 0
      ? 100
      : Math.min(100, Math.trunc((spentSoFarPaise * 100) / discretionaryBudgetPaise));

  const expectedPacePaise = Math.trunc((discretionaryBudgetPaise * currentDay) / totalDays);
  const paceThresholdPaise = expectedPacePaise + Math.trunc((expectedPacePaise * 5) / 100);

  let status: TodayStatus = 'on_track';
  let statusLine = 'On track — spending pace is within your monthly plan.';

  if (
    remainingBudgetPaise <= 0 ||
    spentSoFarPaise > discretionaryBudgetPaise ||
    (spentSoFarPaise > paceThresholdPaise && !activeRecovery)
  ) {
    status = 'over';
    statusLine = 'Over pace — pick a recovery option below to get back on plan.';
  } else if (
    activeRecovery ||
    safeToSpendTodayPaise < Math.trunc((dailyBaselinePaise * 75) / 100)
  ) {
    status = 'caution';
    statusLine = activeRecovery
      ? 'Recovery active — stick to your adjusted daily limit.'
      : 'Caution — daily allowance has tightened to protect your savings goal.';
  }

  const todayTransactions = transactions
    .filter((t) => t.date === todayIso)
    .sort((a, b) => b.amountPaise - a.amountPaise);

  return {
    safeToSpendTodayPaise,
    dailyBaselinePaise,
    expectedIncomePaise,
    committedOutflowsPaise: fixedObligationsPaise + committedSavingsPaise + upcomingBillsThisMonthPaise,
    discretionaryBudgetPaise,
    goalContributionMonthlyPaise: effectiveGoalContributionPaise,
    goalAllocationTodayPaise,
    upcomingBillsThisMonthPaise,
    spentSoFarPaise,
    remainingBudgetPaise,
    daysLeftInMonth,
    progressPercent,
    status,
    statusLine,
    recoveryModeLabel,
    todayTransactions,
  };
}

export function computePositionSummary(
  profile: FinancialProfile,
  loans: LoanItem[],
  assets: AssetItem[],
  transactions: Transaction[],
  now: Date = new Date(),
): PositionSummary {
  const bankIncludedPaise = assets.some((a) => a.type === 'bank') ? 0 : profile.bankBalancePaise;
  const assetsTotalFromList = assets.reduce((sum, a) => sum + a.valuePaise, 0);
  const totalAssetsPaise = assetsTotalFromList + bankIncludedPaise;

  const totalLiabilitiesPaise = loans.reduce((sum, l) => sum + l.outstandingPaise, 0);
  const netWorthPaise = totalAssetsPaise - totalLiabilitiesPaise;

  const liquidAssetsPaise =
    assets
      .filter((a) => a.liquidity === 'liquid')
      .reduce((sum, a) => sum + a.valuePaise, 0) + bankIncludedPaise;

  const totalLoanEmisPaise = loans.reduce((sum, l) => sum + l.emiPaise, 0);
  const essentialMonthlyPaise =
    profile.rentPaise +
    Math.max(profile.emiObligationsPaise, totalLoanEmisPaise) +
    profile.insuranceMonthlyPaise +
    2500000; // ₹25,000 essential groceries/utilities baseline if not separately itemized

  const emergencyMonthsTenths =
    essentialMonthlyPaise <= 0
      ? 0
      : Math.trunc((liquidAssetsPaise * 10) / essentialMonthlyPaise);

  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthCredits = transactions
    .filter((t) => t.date.startsWith(monthKey) && t.type === 'credit')
    .reduce((sum, t) => sum + t.amountPaise, 0);
  const monthDebits = transactions
    .filter((t) => t.date.startsWith(monthKey) && t.type === 'debit')
    .reduce((sum, t) => sum + t.amountPaise, 0);

  const monthlyInPaise = monthCredits > 0 ? monthCredits : profile.monthlyIncomePaise;
  const monthlyOutPaise =
    monthDebits > 0
      ? monthDebits
      : profile.rentPaise + profile.emiObligationsPaise + profile.insuranceMonthlyPaise;

  const assetBreakdown = [
    ...(bankIncludedPaise > 0
      ? [{ label: 'Bank Balance', valuePaise: bankIncludedPaise, liquidity: 'liquid' as const }]
      : []),
    ...assets.map((a) => ({ label: a.name, valuePaise: a.valuePaise, liquidity: a.liquidity })),
  ];

  return {
    netWorthPaise,
    totalAssetsPaise,
    totalLiabilitiesPaise,
    liquidAssetsPaise,
    essentialMonthlyPaise,
    emergencyMonthsTenths,
    monthlyInPaise,
    monthlyOutPaise,
    assetBreakdown,
    loanBreakdown: loans,
  };
}

export function computeSpendSummary(
  transactions: Transaction[],
  now: Date = new Date(),
  targetMonthKey?: string,
): SpendSummary {
  const monthKey =
    targetMonthKey ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const monthDebits = transactions.filter((t) => t.type === 'debit' && t.date.startsWith(monthKey));
  const totalSpentPaise = monthDebits.reduce((sum, t) => sum + t.amountPaise, 0);

  const catMap = new Map<Category, { amountPaise: number; count: number }>();
  const merchMap = new Map<string, { displayName: string; amountPaise: number; count: number }>();

  for (const t of monthDebits) {
    const prev = catMap.get(t.category) ?? { amountPaise: 0, count: 0 };
    catMap.set(t.category, { amountPaise: prev.amountPaise + t.amountPaise, count: prev.count + 1 });

    const mPrev = merchMap.get(t.merchantKey) ?? {
      displayName: t.merchantKey.toUpperCase(),
      amountPaise: 0,
      count: 0,
    };
    merchMap.set(t.merchantKey, {
      displayName: mPrev.displayName,
      amountPaise: mPrev.amountPaise + t.amountPaise,
      count: mPrev.count + 1,
    });
  }

  const categoryBreakdown = Array.from(catMap.entries())
    .map(([category, v]) => ({ category, amountPaise: v.amountPaise, count: v.count }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const topMerchants = Array.from(merchMap.entries())
    .map(([merchantKey, v]) => ({ merchantKey, ...v }))
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .slice(0, 6);

  // Last 6 months trend
  const monthlyTrend: { month: string; label: string; spentPaise: number }[] = [];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const spentPaise = transactions
      .filter((t) => t.type === 'debit' && t.date.startsWith(mKey))
      .reduce((sum, t) => sum + t.amountPaise, 0);
    monthlyTrend.push({ month: mKey, label: monthNames[d.getMonth()], spentPaise });
  }

  const uncategorizedQueue = transactions
    .filter((t) => t.type === 'debit' && t.category === 'Uncategorized')
    .sort((a, b) => b.date.localeCompare(a.date));

  return {
    monthKey,
    totalSpentPaise,
    categoryBreakdown,
    monthlyTrend,
    topMerchants,
    uncategorizedQueue,
  };
}
