import { formatINR } from './money';
import type {
  AssetItem,
  FinancialProfile,
  GoalItem,
  GoalPlan,
  GoalPriority,
  GoalStatus,
  GoalsOverview,
  LoanItem,
  RedemptionAssumptions,
  RedemptionStep,
} from './types';

export const TAX_DISCLAIMER =
  'Tax and exit-load figures are editable planning estimates only, not tax or investment advice.';

export function defaultRedemptionAssumptions(): RedemptionAssumptions {
  return {
    emergencyTargetMonths: 6,
    liquidTaxBps: 0, // User-editable (e.g. 3000 = 30% slab on gains)
    liquidExitLoadBps: 0,
    debtTaxBps: 2000, // 20% estimate
    debtExitLoadBps: 50, // 0.5% estimate
    fdTaxBps: 2000, // 20% estimate
    fdExitLoadBps: 100, // 1.0% premature penalty estimate
    equityTaxBps: 1250, // 12.5% LTCG estimate
    equityExitLoadBps: 100, // 1.0% exit load estimate
  };
}

export function monthsRemaining(targetDateIso: string, now: Date = new Date()): number {
  const parts = targetDateIso.split('-').map((p) => parseInt(p, 10));
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return 1;
  const diff = (parts[0] - now.getFullYear()) * 12 + (parts[1] - (now.getMonth() + 1));
  return Math.max(1, diff);
}

export function computeEffectiveTargetPaise(targetAmountPaise: number, bufferPercent: number): number {
  const safeBuffer = Math.max(0, Math.trunc(bufferPercent));
  return targetAmountPaise + Math.trunc((targetAmountPaise * safeBuffer) / 100);
}

export function computeWhatIfMonthlyPaise(
  targetAmountPaise: number,
  bufferPercent: number,
  savedSoFarPaise: number,
  monthsLeft: number,
): number {
  const eff = computeEffectiveTargetPaise(targetAmountPaise, bufferPercent);
  const gap = Math.max(0, eff - savedSoFarPaise);
  const m = Math.max(1, Math.trunc(monthsLeft));
  if (gap === 0) return 0;
  return Math.trunc((gap + m - 1) / m);
}

const PRIORITY_RANK: Record<GoalPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function computeGoalsOverview(
  profile: FinancialProfile,
  loans: LoanItem[],
  assets: AssetItem[],
  goals: GoalItem[],
  assumptions: RedemptionAssumptions,
  now: Date = new Date(),
): GoalsOverview {
  const totalLoanEmisPaise = loans.reduce((s, l) => s + l.emiPaise, 0);
  const essentialMonthlyPaise =
    profile.rentPaise +
    Math.max(profile.emiObligationsPaise, totalLoanEmisPaise) +
    profile.insuranceMonthlyPaise +
    2500000;

  const emergencyTargetMonths = Math.max(1, assumptions.emergencyTargetMonths);
  const emergencyFloorPaise = essentialMonthlyPaise * emergencyTargetMonths;

  const bankIncludedPaise = assets.some((a) => a.type === 'bank') ? 0 : profile.bankBalancePaise;
  const liquidAssetsTotalPaise =
    assets
      .filter((a) => a.liquidity === 'liquid')
      .reduce((s, a) => s + a.valuePaise, 0) + bankIncludedPaise;

  const emergencyShortfallPaise = Math.max(0, emergencyFloorPaise - liquidAssetsTotalPaise);

  // Only excess liquid cash ABOVE the emergency floor may be redeemed!
  const excessLiquidGrossPaise = Math.max(0, liquidAssetsTotalPaise - emergencyFloorPaise);

  const debtGrossPaise = assets
    .filter((a) => a.type === 'other' && a.liquidity === 'semi_liquid')
    .reduce((s, a) => s + a.valuePaise, 0);
  const fdGrossPaise = assets
    .filter((a) => a.type === 'fd')
    .reduce((s, a) => s + a.valuePaise, 0);
  const equityGrossPaise = assets
    .filter((a) => a.type === 'mutual_fund' || a.type === 'stocks')
    .reduce((s, a) => s + a.valuePaise, 0);

  // Mutable pools shared across goals in priority order
  const buckets: Array<{
    bucket: 'liquid' | 'debt' | 'fd' | 'equity';
    label: string;
    remainingGrossPaise: number;
    taxBps: number;
    exitLoadBps: number;
  }> = [
    {
      bucket: 'liquid',
      label: 'Liquid Funds (Above Emergency Floor)',
      remainingGrossPaise: excessLiquidGrossPaise,
      taxBps: assumptions.liquidTaxBps,
      exitLoadBps: assumptions.liquidExitLoadBps,
    },
    {
      bucket: 'debt',
      label: 'Debt Funds',
      remainingGrossPaise: debtGrossPaise,
      taxBps: assumptions.debtTaxBps,
      exitLoadBps: assumptions.debtExitLoadBps,
    },
    {
      bucket: 'fd',
      label: 'Fixed Deposits',
      remainingGrossPaise: fdGrossPaise,
      taxBps: assumptions.fdTaxBps,
      exitLoadBps: assumptions.fdExitLoadBps,
    },
    {
      bucket: 'equity',
      label: 'Equity & Mutual Funds',
      remainingGrossPaise: equityGrossPaise,
      taxBps: assumptions.equityTaxBps,
      exitLoadBps: assumptions.equityExitLoadBps,
    },
  ];

  // Available monthly cash-flow surplus before goals
  const fixedOutPaise =
    profile.rentPaise +
    profile.emiObligationsPaise +
    profile.insuranceMonthlyPaise +
    profile.sipCommittedPaise;
  const monthlySurplusAvailablePaise = Math.max(0, profile.monthlyIncomePaise - fixedOutPaise);
  let remainingMonthlySurplusPaise = monthlySurplusAvailablePaise;

  const sortedGoals = [...goals].sort((a, b) => {
    const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pDiff !== 0) return pDiff;
    return a.targetDate.localeCompare(b.targetDate);
  });

  const competingNames: string[] = [];
  const plans: GoalPlan[] = [];

  for (const goal of sortedGoals) {
    const mLeft = monthsRemaining(goal.targetDate, now);
    const effectiveTargetPaise = computeEffectiveTargetPaise(goal.targetAmountPaise, goal.bufferPercent);
    const gapPaise = Math.max(0, effectiveTargetPaise - goal.savedSoFarPaise);
    const requiredMonthlyPaise = computeWhatIfMonthlyPaise(
      goal.targetAmountPaise,
      goal.bufferPercent,
      goal.savedSoFarPaise,
      mLeft,
    );
    const progressPercent =
      effectiveTargetPaise <= 0
        ? 100
        : Math.min(100, Math.trunc((goal.savedSoFarPaise * 100) / effectiveTargetPaise));

    // (a) Monthly savings from cash flow
    const desiredMonthly =
      goal.committedMonthlyPaise > 0 ? goal.committedMonthlyPaise : requiredMonthlyPaise;
    const cashFlowMonthlyAllocatedPaise = Math.min(remainingMonthlySurplusPaise, requiredMonthlyPaise);
    remainingMonthlySurplusPaise = Math.max(0, remainingMonthlySurplusPaise - cashFlowMonthlyAllocatedPaise);

    const cashFlowCoveredPaise = Math.min(gapPaise, cashFlowMonthlyAllocatedPaise * mLeft);
    let remainingGap = Math.max(0, gapPaise - cashFlowCoveredPaise);

    // (b) Redeem existing investments in cheapest order (liquid -> debt -> fd -> equity)
    const redemptionSteps: RedemptionStep[] = [];
    for (const b of buckets) {
      if (remainingGap <= 0) break;
      if (b.remainingGrossPaise <= 0) continue;

      const netRateBps = Math.max(100, 10000 - b.taxBps - b.exitLoadBps);
      const maxNetFromBucket = Math.trunc((b.remainingGrossPaise * netRateBps) / 10000);
      if (maxNetFromBucket <= 0) continue;

      const useNetPaise = Math.min(remainingGap, maxNetFromBucket);
      const useGrossPaise = Math.min(
        b.remainingGrossPaise,
        Math.trunc((useNetPaise * 10000 + netRateBps - 1) / netRateBps),
      );
      const estimatedTaxPaise = Math.trunc((useGrossPaise * b.taxBps) / 10000);
      const estimatedExitLoadPaise = Math.trunc((useGrossPaise * b.exitLoadBps) / 10000);

      b.remainingGrossPaise = Math.max(0, b.remainingGrossPaise - useGrossPaise);
      remainingGap = Math.max(0, remainingGap - useNetPaise);

      redemptionSteps.push({
        bucket: b.bucket,
        label: b.label,
        availableNetPaise: maxNetFromBucket,
        useGrossPaise,
        useNetPaise,
        estimatedTaxPaise,
        estimatedExitLoadPaise,
      });
    }

    const unfundedGapPaise = remainingGap;
    const competes =
      gapPaise > 0 &&
      (cashFlowMonthlyAllocatedPaise < desiredMonthly || unfundedGapPaise > 0) &&
      sortedGoals.length > 1;
    if (competes) {
      competingNames.push(goal.name);
    }

    let status: GoalStatus = 'on_track';
    if (gapPaise === 0) {
      status = 'on_track';
    } else if (unfundedGapPaise > 0) {
      status = 'at_risk';
    } else if (cashFlowMonthlyAllocatedPaise < requiredMonthlyPaise) {
      status = 'behind';
    }

    let recommendation = '';
    if (gapPaise === 0) {
      recommendation = 'Fully funded (including your cost buffer). Keep funds parked safely.';
    } else if (cashFlowCoveredPaise >= gapPaise) {
      recommendation = `Save ${formatINR(requiredMonthlyPaise)}/mo from cash flow for ${mLeft} months — no investment redemption needed.`;
    } else if (unfundedGapPaise === 0) {
      const sources = redemptionSteps.map((s) => `${formatINR(s.useNetPaise)} from ${s.label}`).join(' + ');
      recommendation = `Save ${formatINR(cashFlowMonthlyAllocatedPaise)}/mo from cash flow and redeem ${sources}. Emergency fund stays protected.`;
    } else {
      recommendation = `Shortfall of ${formatINR(unfundedGapPaise)} even after cash flow & safe redemptions. Extend target date or reduce target; do not dip below your ${emergencyTargetMonths}-month emergency floor.`;
    }

    plans.push({
      goal,
      effectiveTargetPaise,
      gapPaise,
      monthsLeft: mLeft,
      requiredMonthlyPaise,
      progressPercent,
      status,
      cashFlowMonthlyAllocatedPaise,
      cashFlowCoveredPaise,
      remainingGapAfterCashFlowPaise: Math.max(0, gapPaise - cashFlowCoveredPaise),
      redemptionSteps,
      unfundedGapPaise,
      competesWithOtherGoals: competes,
      recommendation,
    });
  }

  const totalCommittedMonthlyPaise = goals.reduce(
    (s, g) => s + (g.committedMonthlyPaise > 0 ? g.committedMonthlyPaise : 0),
    0,
  );

  const competingGoalsWarning =
    competingNames.length >= 2 || (competingNames.length === 1 && goals.length > 1)
      ? `Goals competing for the same surplus/investments: ${competingNames.join(', ')}. Higher-priority goals are funded first.`
      : null;

  return {
    plans,
    totalCommittedMonthlyPaise,
    monthlySurplusAvailablePaise,
    emergencyFloorPaise,
    currentLiquidCashPaise: liquidAssetsTotalPaise,
    emergencyShortfallPaise,
    competingGoalsWarning,
    taxDisclaimer: TAX_DISCLAIMER,
  };
}
