export type Category =
  | 'Food & Dining'
  | 'Groceries'
  | 'Transport & Fuel'
  | 'Utilities & Bills'
  | 'Shopping'
  | 'Health & Medical'
  | 'Rent & Housing'
  | 'Subscriptions'
  | 'Small and Habit'
  | 'Investments & SIP'
  | 'EMI & Debt'
  | 'Income'
  | 'Other'
  | 'Uncategorized';

export const EXPENSE_CATEGORIES: Category[] = [
  'Food & Dining',
  'Groceries',
  'Transport & Fuel',
  'Utilities & Bills',
  'Shopping',
  'Health & Medical',
  'Rent & Housing',
  'Subscriptions',
  'Small and Habit',
  'Other',
];

export type LiquidityType = 'liquid' | 'semi_liquid' | 'locked';
export type AssetType = 'bank' | 'mutual_fund' | 'stocks' | 'fd' | 'gold' | 'epf_ppf' | 'property' | 'other';

export interface LoanItem {
  id: string;
  name: string;
  outstandingPaise: number;
  annualRateBps: number; // e.g., 850 = 8.50%
  emiPaise: number;
  monthsLeft?: number;
  isIncomplete?: boolean;
}

export interface AssetItem {
  id: string;
  name: string;
  type: AssetType;
  valuePaise: number;
  liquidity: LiquidityType;
}

export interface FinancialProfile {
  id: 'primary';
  monthlyIncomePaise: number;
  rentPaise: number;
  emiObligationsPaise: number;
  insuranceMonthlyPaise: number;
  sipCommittedPaise: number;
  bankBalancePaise: number;
  onboardingCompleted: boolean;
  isSampleData: boolean;
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  merchantKey: string;
  amountPaise: number; // Always positive integer paise
  type: 'debit' | 'credit';
  balancePaise: number | null;
  category: Category;
  source: 'hdfc' | 'icici' | 'sbi' | 'axis' | 'generic' | 'manual';
}

export interface MerchantRule {
  merchantKey: string;
  category: Category;
  updatedAt: string;
}

export type TodayStatus = 'on_track' | 'caution' | 'over';

export interface TodaySummary {
  safeToSpendTodayPaise: number;
  dailyBaselinePaise: number;
  expectedIncomePaise: number;
  committedOutflowsPaise: number;
  discretionaryBudgetPaise: number;
  goalContributionMonthlyPaise: number;
  goalAllocationTodayPaise: number;
  upcomingBillsThisMonthPaise: number;
  spentSoFarPaise: number;
  remainingBudgetPaise: number;
  daysLeftInMonth: number;
  progressPercent: number;
  status: TodayStatus;
  statusLine: string;
  recoveryModeLabel: string | null;
  todayTransactions: Transaction[];
}

export interface UpcomingBill {
  id: string;
  name: string;
  amountPaise: number;
  dueDate: string; // YYYY-MM-DD
}

export type RecoveryMode = 'spread_days' | 'cut_categories' | 'reduce_goal';

export interface RecoveryChoice {
  mode: RecoveryMode;
  monthKey: string;
  acceptedAtDay: number;
  totalDaysInPlan: number;
  overspendPaise: number;
  targetGoalId?: string;
}

export interface CategoryCutSuggestion {
  category: Category;
  spentPaise: number;
  suggestedCutPaise: number;
}

export interface OverspendAnalysis {
  isOver: boolean;
  overspendPaise: number;
  expectedPacePaise: number;
  daysLeftInMonth: number;
  spreadTrimPerDayPaise: number;
  spreadSummary: string;
  categoryCuts: CategoryCutSuggestion[];
  goalSlipName: string | null;
  goalSlipMonths: number;
  goalIdToReduce: string | null;
}

export interface ForecastPoint {
  dayIndex: number;
  date: string;
  label: string;
  balancePaise: number;
  bufferPaise: number;
}

export interface ForecastSummary {
  points: ForecastPoint[];
  minBufferPaise: number;
  minProjectedBalancePaise: number;
  firstDipDate: string | null;
  firstDipBalancePaise: number | null;
  avgDailyEssentialPaise: number;
  avgDailyFlexiblePaise: number;
  suggestedFixes: string[];
}

export type RecurringKind =
  | 'salary'
  | 'emi'
  | 'sip'
  | 'insurance'
  | 'rent'
  | 'subscription_utility';

export interface DetectedRecurringItem {
  signature: string;
  kind: RecurringKind;
  label: string;
  merchantKey: string;
  amountPaise: number;
  dayOfMonth: number;
  monthsSeen: number;
  promptText: string;
  sampleDescription: string;
}

export interface ConfirmedRecurringItem {
  signature: string;
  kind: RecurringKind;
  name: string;
  amountPaise: number;
  dayOfMonth: number;
  linkedLoanId?: string;
}

export interface RecurringChangeAlert {
  signature: string;
  kind: 'amount_changed' | 'stopped' | 'new_recurring';
  message: string;
}

export type GoalPriority = 'high' | 'medium' | 'low';
export type GoalStatus = 'on_track' | 'behind' | 'at_risk';

export interface GoalItem {
  id: string;
  name: string;
  targetAmountPaise: number;
  targetDate: string; // YYYY-MM-DD
  priority: GoalPriority;
  savedSoFarPaise: number;
  bufferPercent: number; // e.g., 10 = 10%
  committedMonthlyPaise: number;
}

export interface RedemptionAssumptions {
  emergencyTargetMonths: number;
  liquidTaxBps: number;
  liquidExitLoadBps: number;
  debtTaxBps: number;
  debtExitLoadBps: number;
  fdTaxBps: number;
  fdExitLoadBps: number;
  equityTaxBps: number;
  equityExitLoadBps: number;
}

export interface RedemptionStep {
  bucket: 'liquid' | 'debt' | 'fd' | 'equity';
  label: string;
  availableNetPaise: number;
  useGrossPaise: number;
  useNetPaise: number;
  estimatedTaxPaise: number;
  estimatedExitLoadPaise: number;
}

export interface GoalPlan {
  goal: GoalItem;
  effectiveTargetPaise: number;
  gapPaise: number;
  monthsLeft: number;
  requiredMonthlyPaise: number;
  progressPercent: number;
  status: GoalStatus;
  cashFlowMonthlyAllocatedPaise: number;
  cashFlowCoveredPaise: number;
  remainingGapAfterCashFlowPaise: number;
  redemptionSteps: RedemptionStep[];
  unfundedGapPaise: number;
  competesWithOtherGoals: boolean;
  recommendation: string;
}

export interface GoalsOverview {
  plans: GoalPlan[];
  totalCommittedMonthlyPaise: number;
  monthlySurplusAvailablePaise: number;
  emergencyFloorPaise: number;
  currentLiquidCashPaise: number;
  emergencyShortfallPaise: number;
  competingGoalsWarning: string | null;
  taxDisclaimer: string;
}

export interface PositionSummary {
  netWorthPaise: number;
  totalAssetsPaise: number;
  totalLiabilitiesPaise: number;
  liquidAssetsPaise: number;
  essentialMonthlyPaise: number;
  emergencyMonthsTenths: number; // e.g. 42 => 4.2 months
  monthlyInPaise: number;
  monthlyOutPaise: number;
  assetBreakdown: { label: string; valuePaise: number; liquidity: LiquidityType }[];
  loanBreakdown: LoanItem[];
}

export interface SpendSummary {
  monthKey: string; // YYYY-MM
  totalSpentPaise: number;
  categoryBreakdown: { category: Category; amountPaise: number; count: number }[];
  monthlyTrend: { month: string; label: string; spentPaise: number }[];
  topMerchants: { merchantKey: string; displayName: string; amountPaise: number; count: number }[];
  uncategorizedQueue: Transaction[];
}
