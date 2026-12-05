import { getDaysInMonth } from './calculations';
import { formatINR } from './money';
import type {
  Category,
  CategoryCutSuggestion,
  FinancialProfile,
  GoalItem,
  OverspendAnalysis,
  Transaction,
  UpcomingBill,
} from './types';

const FIXED_OR_SAVING_CATEGORIES = new Set<Category>([
  'Rent & Housing',
  'EMI & Debt',
  'Investments & SIP',
]);

// Only flexible/discretionary categories may be suggested for cuts (never Rent, EMIs, Insurance, or Groceries)
const FLEXIBLE_CUT_CATEGORIES: Category[] = [
  'Food & Dining',
  'Shopping',
  'Small and Habit',
  'Subscriptions',
  'Other',
];

export function sumUpcomingBillsForMonth(bills: UpcomingBill[], monthKey: string): number {
  return bills
    .filter((b) => b.dueDate.startsWith(monthKey))
    .reduce((sum, b) => sum + b.amountPaise, 0);
}

export function computeOverspendAnalysis(
  profile: FinancialProfile,
  transactions: Transaction[],
  goals: GoalItem[],
  upcomingBills: UpcomingBill[],
  now: Date = new Date(),
): OverspendAnalysis {
  const year = now.getFullYear();
  const month0 = now.getMonth();
  const totalDays = getDaysInMonth(year, month0);
  const currentDay = now.getDate();
  const daysLeftInMonth = Math.max(1, totalDays - currentDay + 1);
  const monthKey = `${year}-${String(month0 + 1).padStart(2, '0')}`;

  const fixedObligationsPaise =
    profile.rentPaise + profile.emiObligationsPaise + profile.insuranceMonthlyPaise;
  const totalGoalMonthlyPaise = goals.reduce(
    (s, g) => s + (g.committedMonthlyPaise > 0 ? g.committedMonthlyPaise : 0),
    0,
  );
  const billsThisMonthPaise = sumUpcomingBillsForMonth(upcomingBills, monthKey);

  const discretionaryBudgetPaise = Math.max(
    0,
    profile.monthlyIncomePaise -
      fixedObligationsPaise -
      profile.sipCommittedPaise -
      totalGoalMonthlyPaise -
      billsThisMonthPaise,
  );

  const expectedPacePaise = Math.trunc((discretionaryBudgetPaise * currentDay) / totalDays);

  const monthVariableDebits = transactions.filter(
    (t) =>
      t.type === 'debit' &&
      t.date.startsWith(monthKey) &&
      !FIXED_OR_SAVING_CATEGORIES.has(t.category),
  );
  const spentSoFarPaise = monthVariableDebits.reduce((sum, t) => sum + t.amountPaise, 0);

  // Over if total spent exceeds monthly budget OR exceeds expected pace by > 5%
  const paceThreshold = expectedPacePaise + Math.trunc((expectedPacePaise * 5) / 100);
  const overBudget = Math.max(0, spentSoFarPaise - discretionaryBudgetPaise);
  const overPace = spentSoFarPaise > paceThreshold ? spentSoFarPaise - expectedPacePaise : 0;
  const overspendPaise = Math.max(overBudget, overPace);
  const isOver = overspendPaise > 0;

  // Option (a): Spread correction evenly over remaining days
  const spreadTrimPerDayPaise = isOver
    ? Math.trunc((overspendPaise + daysLeftInMonth - 1) / daysLeftInMonth)
    : 0;
  const spreadSummary = isOver
    ? `You are ${formatINR(overspendPaise)} over. Trim ${formatINR(spreadTrimPerDayPaise)} per day for the next ${daysLeftInMonth} day${daysLeftInMonth === 1 ? '' : 's'} to get back on plan.`
    : 'You are on plan — no recovery needed.';

  // Option (b): Cut specific flexible categories proportionally (never essentials)
  const flexSpendMap = new Map<Category, number>();
  for (const t of monthVariableDebits) {
    if (FLEXIBLE_CUT_CATEGORIES.includes(t.category)) {
      flexSpendMap.set(t.category, (flexSpendMap.get(t.category) ?? 0) + t.amountPaise);
    }
  }
  const totalFlexSpent = Array.from(flexSpendMap.values()).reduce((s, v) => s + v, 0);
  const categoryCuts: CategoryCutSuggestion[] = [];
  if (isOver && totalFlexSpent > 0) {
    let remainingToCut = overspendPaise;
    const sortedFlex = Array.from(flexSpendMap.entries()).sort((a, b) => b[1] - a[1]);
    for (let i = 0; i < sortedFlex.length; i++) {
      const [cat, spent] = sortedFlex[i];
      if (remainingToCut <= 0) break;
      const share =
        i === sortedFlex.length - 1
          ? Math.min(remainingToCut, spent)
          : Math.min(spent, Math.trunc((overspendPaise * spent) / totalFlexSpent));
      if (share > 0) {
        categoryCuts.push({ category: cat, spentPaise: spent, suggestedCutPaise: share });
        remainingToCut = Math.max(0, remainingToCut - share);
      }
    }
  }

  // Option (c): Absorb by reducing this month's lowest-priority goal contribution
  const sortedGoals = [...goals].sort((a, b) => {
    const rank = { low: 0, medium: 1, high: 2 };
    return rank[a.priority] - rank[b.priority];
  });
  const targetGoal = sortedGoals.find((g) => g.committedMonthlyPaise > 0) ?? sortedGoals[0] ?? null;
  let goalSlipMonths = 0;
  if (isOver && targetGoal && targetGoal.committedMonthlyPaise > 0) {
    goalSlipMonths = Math.max(
      1,
      Math.trunc((overspendPaise + targetGoal.committedMonthlyPaise - 1) / targetGoal.committedMonthlyPaise),
    );
  }

  return {
    isOver,
    overspendPaise,
    expectedPacePaise,
    daysLeftInMonth,
    spreadTrimPerDayPaise,
    spreadSummary,
    categoryCuts,
    goalSlipName: targetGoal ? targetGoal.name : null,
    goalSlipMonths,
    goalIdToReduce: targetGoal ? targetGoal.id : null,
  };
}
