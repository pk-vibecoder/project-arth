import { formatINR } from './money';
import type {
  Category,
  FinancialProfile,
  ForecastPoint,
  ForecastSummary,
  GoalItem,
  LoanItem,
  Transaction,
  UpcomingBill,
} from './types';

const ESSENTIAL_VARIABLE_CATEGORIES = new Set<Category>([
  'Groceries',
  'Utilities & Bills',
  'Health & Medical',
  'Transport & Fuel',
]);

const FIXED_CATEGORIES = new Set<Category>([
  'Rent & Housing',
  'EMI & Debt',
  'Investments & SIP',
]);

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function compute90DayForecast(
  profile: FinancialProfile,
  loans: LoanItem[],
  transactions: Transaction[],
  goals: GoalItem[],
  upcomingBills: UpcomingBill[],
  minBufferPaise: number = 2500000,
  now: Date = new Date(),
): ForecastSummary {
  // Average daily spend over last 60 days, split into essential vs flexible
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60);
  const cutoffIso = toIsoDate(cutoff);
  const todayIso = toIsoDate(now);

  let essential60Paise = 0;
  let flexible60Paise = 0;

  for (const t of transactions) {
    if (t.type !== 'debit') continue;
    if (t.date < cutoffIso || t.date > todayIso) continue;
    if (FIXED_CATEGORIES.has(t.category)) continue;

    if (ESSENTIAL_VARIABLE_CATEGORIES.has(t.category)) {
      essential60Paise += t.amountPaise;
    } else {
      flexible60Paise += t.amountPaise;
    }
  }

  const avgDailyEssentialPaise = Math.trunc(essential60Paise / 60);
  const avgDailyFlexiblePaise = Math.trunc(flexible60Paise / 60);
  const avgDailyTotalPaise = avgDailyEssentialPaise + avgDailyFlexiblePaise;

  const totalLoanEmis = loans.reduce((s, l) => s + l.emiPaise, 0);
  const monthlyFixedOutPaise =
    profile.rentPaise +
    Math.max(profile.emiObligationsPaise, totalLoanEmis) +
    profile.insuranceMonthlyPaise +
    profile.sipCommittedPaise;

  const monthlyGoalsPaise = goals.reduce(
    (s, g) => s + (g.committedMonthlyPaise > 0 ? g.committedMonthlyPaise : 0),
    0,
  );

  const billsByDate = new Map<string, number>();
  for (const b of upcomingBills) {
    billsByDate.set(b.dueDate, (billsByDate.get(b.dueDate) ?? 0) + b.amountPaise);
  }

  const points: ForecastPoint[] = [];
  let runningBalancePaise = profile.bankBalancePaise;
  let minProjectedBalancePaise = runningBalancePaise;
  let firstDipDate: string | null = null;
  let firstDipBalancePaise: number | null = null;

  const monthShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  for (let i = 0; i < 90; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const dIso = toIsoDate(d);
    const isLastDayOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() === d.getDate();

    if (i > 0) {
      // Salary credited on last day of month (for prior-month-end salary) or 1st fixed commitments
      if (isLastDayOfMonth) {
        runningBalancePaise += profile.monthlyIncomePaise;
      }
      if (d.getDate() === 1) {
        runningBalancePaise -= monthlyFixedOutPaise;
        runningBalancePaise -= monthlyGoalsPaise;
      }
      // One-off / annual upcoming big bills
      runningBalancePaise -= billsByDate.get(dIso) ?? 0;
      // Average daily spend
      runningBalancePaise -= avgDailyTotalPaise;
    }

    if (runningBalancePaise < minProjectedBalancePaise) {
      minProjectedBalancePaise = runningBalancePaise;
    }
    if (firstDipDate === null && runningBalancePaise < minBufferPaise) {
      firstDipDate = dIso;
      firstDipBalancePaise = runningBalancePaise;
    }

    points.push({
      dayIndex: i,
      date: dIso,
      label: `${d.getDate()} ${monthShort[d.getMonth()]}`,
      balancePaise: runningBalancePaise,
      bufferPaise: minBufferPaise,
    });
  }

  const suggestedFixes: string[] = [];
  if (firstDipDate !== null) {
    const shortfall = minBufferPaise - minProjectedBalancePaise;
    if (monthlyGoalsPaise > 0) {
      suggestedFixes.push(
        `Pause or delay goal contributions (${formatINR(monthlyGoalsPaise)}/mo) to keep up to ${formatINR(monthlyGoalsPaise * 3)} in liquid cash over 90 days.`,
      );
    }
    const dailyCutNeeded = Math.trunc((shortfall + 89) / 90);
    if (avgDailyFlexiblePaise > 0) {
      const practicalCut = Math.min(avgDailyFlexiblePaise, dailyCutNeeded);
      suggestedFixes.push(
        `Cut flexible daily spend by ${formatINR(practicalCut)}/day (out of ${formatINR(avgDailyFlexiblePaise)}/day flexible average) to protect your ${formatINR(minBufferPaise)} buffer.`,
      );
    }
    if (suggestedFixes.length < 2) {
      suggestedFixes.push(
        `Reschedule or stagger upcoming big bills to keep at least ${formatINR(shortfall)} above your ${formatINR(minBufferPaise)} floor.`,
      );
    }
  }

  return {
    points,
    minBufferPaise,
    minProjectedBalancePaise,
    firstDipDate,
    firstDipBalancePaise,
    avgDailyEssentialPaise,
    avgDailyFlexiblePaise,
    suggestedFixes: suggestedFixes.slice(0, 2),
  };
}
