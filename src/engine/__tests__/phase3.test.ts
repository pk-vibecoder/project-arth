import { describe, expect, it } from 'vitest';
import { computeTodaySummary } from '../calculations';
import { compute90DayForecast } from '../forecast';
import { computeOverspendAnalysis } from '../recovery';
import type { FinancialProfile, GoalItem, RecoveryChoice, Transaction, UpcomingBill } from '../types';

const profile: FinancialProfile = {
  id: 'primary',
  monthlyIncomePaise: 10000000, // ₹1,00,000
  rentPaise: 2000000, // ₹20,000
  emiObligationsPaise: 1000000, // ₹10,000
  insuranceMonthlyPaise: 0,
  sipCommittedPaise: 1000000, // ₹10,000
  bankBalancePaise: 6000000, // ₹60,000
  onboardingCompleted: true,
  isSampleData: false,
};
// Discretionary monthly = ₹1,00,000 - ₹40,000 = ₹60,000 (6000000 paise)

function makeTx(id: string, date: string, amountPaise: number, category: Transaction['category']): Transaction {
  return {
    id,
    date,
    description: category,
    merchantKey: category.toLowerCase(),
    amountPaise,
    type: 'debit',
    balancePaise: null,
    category,
    source: 'manual',
  };
}

describe('Phase 3: Overspend Recovery & 90-Day Forecast', () => {
  it('1. Exactly on budget: on_track and no overspend', () => {
    // 15th of 30-day month (Nov 15): expected pace = 60,000 * 15 / 30 = ₹30,000
    const now = new Date(2026, 10, 15);
    const txs = [makeTx('t1', '2026-11-10', 3000000, 'Groceries')];
    const analysis = computeOverspendAnalysis(profile, txs, [], [], now);
    const today = computeTodaySummary(profile, txs, now);

    expect(analysis.isOver).toBe(false);
    expect(analysis.overspendPaise).toBe(0);
    expect(today.status).toBe('on_track');
  });

  it('2. Slightly over pace: flags overspend, excludes essentials from cuts, and computes recovery label', () => {
    // Dec 21 (11 days left in 31-day Dec):
    // Expected pace = trunc(60,00,000 * 21 / 31) = 40,64,516 paise (~₹40,645)
    // Spent = ₹30,000 Groceries + ₹12,645.16 Dining = ₹42,645.16 => ~₹2,000 over pace!
    const now = new Date(2026, 11, 21);
    const txs = [
      makeTx('t1', '2026-12-05', 3000000, 'Groceries'),
      makeTx('t2', '2026-12-18', 1264516, 'Food & Dining'),
    ];
    const goals: GoalItem[] = [
      {
        id: 'g1',
        name: 'Interiors',
        targetAmountPaise: 50000000,
        targetDate: '2027-06-01',
        priority: 'medium',
        savedSoFarPaise: 0,
        bufferPercent: 10,
        committedMonthlyPaise: 1000000,
      },
    ];
    const analysis = computeOverspendAnalysis(profile, txs, goals, [], now);
    expect(analysis.isOver).toBe(true);
    expect(analysis.daysLeftInMonth).toBe(11);
    // Groceries must NEVER be suggested for cuts
    expect(analysis.categoryCuts.some((c) => c.category === 'Groceries')).toBe(false);
    expect(analysis.categoryCuts[0].category).toBe('Food & Dining');

    // Accept recovery on day 21, check on day 23 => "Recovery mode: day 3 of 11"
    const choice: RecoveryChoice = {
      mode: 'spread_days',
      monthKey: '2026-12',
      acceptedAtDay: 21,
      totalDaysInPlan: 11,
      overspendPaise: analysis.overspendPaise,
    };
    const day23 = new Date(2026, 11, 23);
    const today23 = computeTodaySummary(profile, txs, day23, 0, [], choice);
    expect(today23.recoveryModeLabel).toBe('Recovery mode: day 3 of 11');
  });

  it('3. Heavily over budget: status is over and Safe-to-Spend is ₹0', () => {
    const now = new Date(2026, 11, 20);
    const txs = [makeTx('t1', '2026-12-12', 6500000, 'Shopping')]; // ₹65,000 > ₹60,000 budget
    const today = computeTodaySummary(profile, txs, now);
    const analysis = computeOverspendAnalysis(profile, txs, [], [], now);

    expect(today.status).toBe('over');
    expect(today.safeToSpendTodayPaise).toBe(0);
    expect(analysis.isOver).toBe(true);
  });

  it('4. Month-end edge case & upcoming big bill reduces Safe-to-Spend', () => {
    // Dec 31 => 1 day left. Spent ₹45,000, plus ₹10,000 upcoming bill on Dec 31 => remaining = ₹5,000
    const dec31 = new Date(2026, 11, 31);
    const txs = [makeTx('t1', '2026-12-10', 4500000, 'Groceries')];
    const bills: UpcomingBill[] = [
      { id: 'b1', name: 'Annual Insurance', amountPaise: 1000000, dueDate: '2026-12-31' },
    ];
    const today = computeTodaySummary(profile, txs, dec31, 0, bills);
    expect(today.daysLeftInMonth).toBe(1);
    expect(today.upcomingBillsThisMonthPaise).toBe(1000000);
    expect(today.safeToSpendTodayPaise).toBe(500000); // ₹5,000
  });

  it('5. 90-day forecast dips below minimum buffer and suggests top 2 fixes', () => {
    // Starting bank = ₹40,000, min buffer = ₹25,000, upcoming ₹20,000 bill in 10 days => dips to ₹20,000
    const now = new Date(2026, 11, 5);
    const lowBankProfile: FinancialProfile = { ...profile, bankBalancePaise: 4000000 };
    const bills: UpcomingBill[] = [
      { id: 'b1', name: 'Annual Car Insurance', amountPaise: 2000000, dueDate: '2026-12-15' },
    ];
    const txs = [makeTx('t1', '2026-11-20', 1800000, 'Food & Dining')]; // ₹300/day flexible avg
    const goals: GoalItem[] = [
      {
        id: 'g1',
        name: 'Travel',
        targetAmountPaise: 10000000,
        targetDate: '2027-06-01',
        priority: 'low',
        savedSoFarPaise: 0,
        bufferPercent: 10,
        committedMonthlyPaise: 1000000,
      },
    ];

    const forecast = compute90DayForecast(lowBankProfile, [], txs, goals, bills, 2500000, now);
    expect(forecast.points).toHaveLength(90);
    expect(forecast.firstDipDate).not.toBeNull();
    expect(forecast.firstDipBalancePaise!).toBeLessThan(2500000);
    expect(forecast.suggestedFixes).toHaveLength(2);
  });
});
