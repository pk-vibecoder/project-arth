import { describe, expect, it } from 'vitest';
import { computeTodaySummary } from '../calculations';
import {
  computeGoalsOverview,
  computeWhatIfMonthlyPaise,
  defaultRedemptionAssumptions,
} from '../goals';
import type { AssetItem, FinancialProfile, GoalItem } from '../types';

const baseProfile: FinancialProfile = {
  id: 'primary',
  monthlyIncomePaise: 15000000, // ₹1,50,000
  rentPaise: 2500000, // ₹25,000
  emiObligationsPaise: 2000000, // ₹20,000
  insuranceMonthlyPaise: 500000, // ₹5,000
  sipCommittedPaise: 2500000, // ₹25,000
  bankBalancePaise: 50000000, // ₹5,00,000
  onboardingCompleted: true,
  isSampleData: false,
};

describe('Goals engine (integer paise)', () => {
  it('applies cost buffer and computes required monthly saving + What-If', () => {
    // Target ₹5,00,000 + 10% buffer = ₹5,50,000; saved ₹1,00,000 => gap ₹4,50,000; 8 months => ₹56,250/mo
    expect(computeWhatIfMonthlyPaise(50000000, 10, 10000000, 8)).toBe(5625000);
    // What-If extending to 12 months => ₹4,50,000 / 12 = ₹37,500/mo
    expect(computeWhatIfMonthlyPaise(50000000, 10, 10000000, 12)).toBe(3750000);
  });

  it('protects emergency fund floor and redeems in cheapest order (liquid -> debt -> fd -> equity)', () => {
    // Essential monthly = 25k + 20k + 5k + 25k baseline = ₹75,000 => 6-month floor = ₹4,50,000
    // Bank liquid = ₹5,00,000 => only ₹50,000 excess liquid may be redeemed!
    const assets: AssetItem[] = [
      { id: 'a1', name: 'Bank', type: 'bank', valuePaise: 50000000, liquidity: 'liquid' },
      { id: 'a2', name: 'Debt Fund', type: 'other', valuePaise: 20000000, liquidity: 'semi_liquid' },
      { id: 'a3', name: 'FD', type: 'fd', valuePaise: 20000000, liquidity: 'semi_liquid' },
      { id: 'a4', name: 'Equity MF', type: 'mutual_fund', valuePaise: 30000000, liquidity: 'semi_liquid' },
    ];
    const now = new Date(2026, 11, 5); // Dec 2026
    const goals: GoalItem[] = [
      {
        id: 'g1',
        name: 'Flat Interiors',
        targetAmountPaise: 80000000, // ₹8,00,000 + 10% = ₹8,80,000
        targetDate: '2027-04-01', // 4 months away
        priority: 'high',
        savedSoFarPaise: 0,
        bufferPercent: 10,
        committedMonthlyPaise: 3000000,
      },
    ];

    const overview = computeGoalsOverview(
      baseProfile,
      [],
      assets,
      goals,
      defaultRedemptionAssumptions(),
      now,
    );
    const plan = overview.plans[0];
    expect(overview.emergencyFloorPaise).toBe(45000000);
    // Cash flow surplus = 150k - 75k = 75k/mo * 4m = ₹3,00,000; remaining gap ₹5,80,000
    expect(plan.redemptionSteps[0].bucket).toBe('liquid');
    expect(plan.redemptionSteps[0].useGrossPaise).toBeLessThanOrEqual(5000000); // Never touches ₹4.5L floor
    expect(plan.redemptionSteps[1].bucket).toBe('debt');
    expect(plan.redemptionSteps[2].bucket).toBe('fd');
  });

  it('warns when two goals compete for the same surplus and deducts goal commits from Safe-to-Spend', () => {
    const now = new Date(2026, 11, 22); // 10 days left in Dec
    const goals: GoalItem[] = [
      {
        id: 'g1',
        name: 'Interiors',
        targetAmountPaise: 50000000,
        targetDate: '2027-04-01',
        priority: 'high',
        savedSoFarPaise: 0,
        bufferPercent: 10,
        committedMonthlyPaise: 2500000, // ₹25,000/mo
      },
      {
        id: 'g2',
        name: 'Vacation',
        targetAmountPaise: 20000000,
        targetDate: '2027-05-01',
        priority: 'medium',
        savedSoFarPaise: 0,
        bufferPercent: 10,
        committedMonthlyPaise: 1000000, // ₹10,000/mo
      },
    ];

    const overview = computeGoalsOverview(
      baseProfile,
      [],
      [{ id: 'a1', name: 'Bank', type: 'bank', valuePaise: 45000000, liquidity: 'liquid' }],
      goals,
      defaultRedemptionAssumptions(),
      now,
    );
    expect(overview.competingGoalsWarning).not.toBeNull();
    expect(overview.totalCommittedMonthlyPaise).toBe(3500000);

    // Safe-to-Spend without goals = (150k - 75k) / 10 = ₹7,500/day
    // Safe-to-Spend with ₹35k goals = (150k - 75k - 35k) / 10 = ₹4,000/day
    const today = computeTodaySummary(baseProfile, [], now, overview.totalCommittedMonthlyPaise);
    expect(today.safeToSpendTodayPaise).toBe(400000);
    expect(today.goalContributionMonthlyPaise).toBe(3500000);
  });
});
