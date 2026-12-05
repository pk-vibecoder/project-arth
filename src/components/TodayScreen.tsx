import React, { useState } from 'react';
import { AlertCircle, Plus, Upload } from 'lucide-react';
import { formatINR, rupeesToPaise } from '../engine/money';
import { categorizeTransaction, extractMerchantKey } from '../engine/categorize';
import type {
  Category,
  DetectedRecurringItem,
  LoanItem,
  OverspendAnalysis,
  RecoveryChoice,
  RecoveryMode,
  RecurringChangeAlert,
  TodaySummary,
  Transaction,
} from '../engine/types';
import { EXPENSE_CATEGORIES } from '../engine/types';

interface Props {
  summary: TodaySummary;
  overspend: OverspendAnalysis;
  activeRecovery: RecoveryChoice | null;
  detectedRecurring: DetectedRecurringItem[];
  changeAlerts: RecurringChangeAlert[];
  pendingLoanToComplete: LoanItem | null;
  learnedRules: Record<string, Category>;
  onOpenImport: () => void;
  onAddManualTx: (tx: Transaction) => Promise<void>;
  onAcceptRecovery: (mode: RecoveryMode) => Promise<void>;
  onClearRecovery: () => Promise<void>;
  onConfirmRecurring: (
    item: DetectedRecurringItem,
    editedAmountPaise?: number,
    editedKind?: DetectedRecurringItem['kind'],
  ) => Promise<void>;
  onIgnoreRecurring: (signature: string) => Promise<void>;
  onCompleteLoan: (loanId: string, outstandingPaise: number, annualRateBps: number, monthsLeft: number) => Promise<void>;
  onDismissLoanPrompt: () => void;
}

export const TodayScreen: React.FC<Props> = ({
  summary,
  overspend,
  activeRecovery,
  detectedRecurring,
  changeAlerts,
  pendingLoanToComplete,
  learnedRules,
  onOpenImport,
  onAddManualTx,
  onAcceptRecovery,
  onClearRecovery,
  onConfirmRecurring,
  onIgnoreRecurring,
  onCompleteLoan,
  onDismissLoanPrompt,
}) => {
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [amount, setAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [catOverride, setCatOverride] = useState<Category | 'auto'>('auto');
  const [editingSig, setEditingSig] = useState<string | null>(null);
  const [editedRupees, setEditedRupees] = useState('');
  const [editedKind, setEditedKind] = useState<DetectedRecurringItem['kind']>('subscription_utility');
  const [loanOut, setLoanOut] = useState('');
  const [loanRate, setLoanRate] = useState('8.5');
  const [loanMonths, setLoanMonths] = useState('120');

  const statusStyles = {
    on_track: { dot: 'bg-[#22C55E]', text: 'text-[#22C55E]', bar: 'bg-[#22C55E]' },
    caution: { dot: 'bg-[#F59E0B]', text: 'text-[#F59E0B]', bar: 'bg-[#F59E0B]' },
    over: { dot: 'bg-[#EF4444]', text: 'text-[#EF4444]', bar: 'bg-[#EF4444]' },
  }[summary.status];

  async function submitQuick(e: React.FormEvent) {
    e.preventDefault();
    const paise = rupeesToPaise(amount);
    if (paise <= 0) return;
    const now = new Date();
    const dateIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const cleanDesc = desc.trim() || 'Quick UPI';
    const category =
      catOverride === 'auto'
        ? categorizeTransaction(cleanDesc, paise, 'debit', learnedRules)
        : catOverride;

    await onAddManualTx({
      id: `manual_${Date.now()}`,
      date: dateIso,
      description: cleanDesc,
      merchantKey: extractMerchantKey(cleanDesc),
      amountPaise: paise,
      type: 'debit',
      balancePaise: null,
      category,
      source: 'manual',
    });
    setAmount('');
    setDesc('');
    setCatOverride('auto');
    setShowQuickAdd(false);
  }

  return (
    <div className="space-y-5">
      {/* Hero Safe-to-Spend Card */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-widest text-slate-400">
              Safe to spend today
            </span>
            {summary.recoveryModeLabel && (
              <span className="px-2 py-0.5 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-[10px] font-semibold text-[#F59E0B]">
                {summary.recoveryModeLabel}
              </span>
            )}
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            {summary.daysLeftInMonth}d left
          </span>
        </div>

        <div className="text-5xl font-semibold tracking-tight text-white tabular-nums">
          {formatINR(summary.safeToSpendTodayPaise)}
        </div>

        {/* Spend-so-far progress bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
            <span>Spent {formatINR(summary.spentSoFarPaise)}</span>
            <span>of {formatINR(summary.discretionaryBudgetPaise)}</span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${statusStyles.bar}`}
              style={{ width: `${summary.progressPercent}%` }}
            />
          </div>
        </div>

        {/* One-line status */}
        <div className="flex items-center gap-2.5 pt-1">
          <span className={`w-2 h-2 rounded-full shrink-0 ${statusStyles.dot}`} />
          <p className={`text-xs font-medium ${statusStyles.text}`}>{summary.statusLine}</p>
        </div>

        {/* Transparent calculation breakdown */}
        {summary.expectedIncomePaise > 0 && (
          <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400 tabular-nums">
            <span>Income {formatINR(summary.expectedIncomePaise)}</span>
            <span>−</span>
            <span>Confirmed Fixed/EMI/SIP {formatINR(summary.committedOutflowsPaise)}</span>
            {summary.goalContributionMonthlyPaise > 0 && (
              <>
                <span>−</span>
                <span>Goals {formatINR(summary.goalContributionMonthlyPaise)}</span>
              </>
            )}
            <span>=</span>
            <span className="text-slate-200 font-medium">
              {formatINR(summary.discretionaryBudgetPaise)} pool
            </span>
          </div>
        )}

        {summary.goalContributionMonthlyPaise > 0 && (
          <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400 tabular-nums">
            <span>Committed to Goals</span>
            <span className="text-[#C4B5FD] font-medium">
              {formatINR(summary.goalAllocationTodayPaise)}/day ({formatINR(summary.goalContributionMonthlyPaise)}/mo)
            </span>
          </div>
        )}
        {summary.upcomingBillsThisMonthPaise > 0 && (
          <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
            <span>Reserved for Upcoming Bills</span>
            <span className="text-slate-200 font-medium">
              {formatINR(summary.upcomingBillsThisMonthPaise)} this mo
            </span>
          </div>
        )}
      </div>

      {/* Change Alerts */}
      {changeAlerts.length > 0 && (
        <div className="rounded-3xl bg-[#131620] border border-[#F59E0B]/35 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#F59E0B]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Recurring Changes Detected</span>
          </div>
          <ul className="space-y-1 text-xs text-slate-200">
            {changeAlerts.map((a, idx) => (
              <li key={idx}>• {a.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* One-Time Loan Completion Prompt after confirming an EMI */}
      {pendingLoanToComplete && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onCompleteLoan(
              pendingLoanToComplete.id,
              rupeesToPaise(loanOut || '0'),
              Math.round(Number(loanRate || 0) * 100),
              Math.max(1, Math.trunc(Number(loanMonths || 12))),
            );
            setLoanOut('');
          }}
          className="rounded-3xl bg-[#131620] border border-[#6E56CF]/40 p-5 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[#C4B5FD] font-semibold uppercase tracking-wider text-[11px]">
              Complete Loan Details: {pendingLoanToComplete.name}
            </span>
            <button type="button" onClick={onDismissLoanPrompt} className="text-slate-400">
              Skip (mark incomplete)
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              required
              placeholder="Outstanding ₹"
              value={loanOut}
              onChange={(e) => setLoanOut(e.target.value)}
              className="px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
            />
            <input
              type="number"
              step="0.1"
              required
              placeholder="Rate %"
              value={loanRate}
              onChange={(e) => setLoanRate(e.target.value)}
              className="px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
            />
            <input
              type="number"
              required
              placeholder="Months left"
              value={loanMonths}
              onChange={(e) => setLoanMonths(e.target.value)}
              className="px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
            />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#6E56CF] text-white font-semibold">
            Save &amp; Link Loan
          </button>
        </form>
      )}

      {/* Recurring Income & Obligation Confirmation Queue */}
      {detectedRecurring.length > 0 && (
        <div className="space-y-3">
          {detectedRecurring.map((item) => {
            const isEditing = editingSig === item.signature;
            return (
              <div
                key={item.signature}
                className="rounded-3xl bg-[#131620] border border-[#6E56CF]/35 p-4 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-widest text-[#6E56CF] font-semibold">
                    Detected {item.label} ({item.monthsSeen} months)
                  </span>
                </div>
                <p className="text-sm text-white font-medium leading-snug">{item.promptText}</p>
                {isEditing && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={editedKind}
                      onChange={(e) => setEditedKind(e.target.value as DetectedRecurringItem['kind'])}
                      className="px-3 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
                    >
                      <option value="subscription_utility">Subscription / Utility</option>
                      <option value="rent">Rent</option>
                      <option value="emi">EMI</option>
                      <option value="sip">SIP / Investment</option>
                      <option value="insurance">Insurance</option>
                      <option value="salary">Salary</option>
                    </select>
                    <input
                      type="number"
                      autoFocus
                      value={editedRupees}
                      onChange={(e) => setEditedRupees(e.target.value)}
                      placeholder="Amount in ₹"
                      className="px-3 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-white tabular-nums"
                    />
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const amt = isEditing && editedRupees ? rupeesToPaise(editedRupees) : undefined;
                      const kind = isEditing ? editedKind : undefined;
                      setEditingSig(null);
                      await onConfirmRecurring(item, amt, kind);
                    }}
                    className="py-2 rounded-xl bg-[#6E56CF] text-white font-semibold"
                  >
                    {isEditing ? 'Save' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSig(isEditing ? null : item.signature);
                      setEditedRupees(String(Math.trunc(item.amountPaise / 100)));
                      setEditedKind(item.kind);
                    }}
                    className="py-2 rounded-xl bg-white/[0.06] text-slate-200 font-medium"
                  >
                    {isEditing ? 'Cancel' : 'Edit'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onIgnoreRecurring(item.signature)}
                    className="py-2 rounded-xl bg-white/[0.04] text-slate-400 font-medium"
                  >
                    Ignore
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Overspend Recovery Plan */}
      {(overspend.isOver || activeRecovery) && (
        <div className="rounded-3xl bg-[#131620] border border-[#F59E0B]/35 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-widest text-[#F59E0B] font-semibold">
              {activeRecovery ? 'Recovery Plan Active' : 'Overspend Recovery'}
            </span>
            {activeRecovery && (
              <button
                type="button"
                onClick={onClearRecovery}
                className="text-[11px] text-slate-400 hover:text-white"
              >
                Reset
              </button>
            )}
          </div>
          <p className="text-xs text-slate-200 leading-relaxed">{overspend.spreadSummary}</p>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => onAcceptRecovery('spread_days')}
              className={`w-full text-left p-3 rounded-2xl border text-xs transition ${
                activeRecovery?.mode === 'spread_days'
                  ? 'bg-[#6E56CF]/20 border-[#6E56CF] text-white'
                  : 'bg-[#0B0D12] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="font-semibold text-white">a) Spread evenly over remaining days</div>
              <div className="text-slate-400 mt-0.5 tabular-nums">
                Trim {formatINR(overspend.spreadTrimPerDayPaise)}/day for {overspend.daysLeftInMonth} days
              </div>
            </button>

            {overspend.categoryCuts.length > 0 && (
              <button
                type="button"
                onClick={() => onAcceptRecovery('cut_categories')}
                className={`w-full text-left p-3 rounded-2xl border text-xs transition ${
                  activeRecovery?.mode === 'cut_categories'
                    ? 'bg-[#6E56CF]/20 border-[#6E56CF] text-white'
                    : 'bg-[#0B0D12] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="font-semibold text-white">b) Cut flexible categories</div>
                <div className="text-slate-400 mt-0.5">
                  {overspend.categoryCuts
                    .map((c) => `${c.category}: -${formatINR(c.suggestedCutPaise)}`)
                    .join(' • ')}
                </div>
              </button>
            )}

            {overspend.goalSlipName && (
              <button
                type="button"
                onClick={() => onAcceptRecovery('reduce_goal')}
                className={`w-full text-left p-3 rounded-2xl border text-xs transition ${
                  activeRecovery?.mode === 'reduce_goal'
                    ? 'bg-[#6E56CF]/20 border-[#6E56CF] text-white'
                    : 'bg-[#0B0D12] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="font-semibold text-white">c) Absorb from this month&apos;s goal</div>
                <div className="text-slate-400 mt-0.5">
                  {overspend.goalSlipName} slips by ~{overspend.goalSlipMonths} month
                  {overspend.goalSlipMonths > 1 ? 's' : ''}
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setShowQuickAdd((v) => !v)}
          className="py-3.5 px-4 rounded-2xl bg-[#6E56CF] hover:bg-[#5E46BF] text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
        >
          <Plus className="w-4 h-4" />
          Log Spend
        </button>
        <button
          type="button"
          onClick={onOpenImport}
          className="py-3.5 px-4 rounded-2xl bg-[#131620] border border-white/[0.08] hover:border-white/20 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition"
        >
          <Upload className="w-4 h-4 text-[#6E56CF]" />
          Import Statement
        </button>
      </div>

      {showQuickAdd && (
        <form
          onSubmit={submitQuick}
          className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-3"
        >
          <input
            type="number"
            required
            autoFocus
            placeholder="Amount in ₹"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full px-4 py-3 rounded-2xl bg-[#0B0D12] border border-white/10 text-white text-lg font-semibold tabular-nums focus:outline-none focus:border-[#6E56CF]"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Merchant / Note"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-xs text-white focus:outline-none focus:border-[#6E56CF]"
            />
            <select
              value={catOverride}
              onChange={(e) => setCatOverride(e.target.value as Category | 'auto')}
              className="px-3 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-[#6E56CF]"
            >
              <option value="auto">Auto-categorize</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-[#6E56CF] text-white text-xs font-semibold"
          >
            Save Transaction
          </button>
        </form>
      )}

      {/* Today's Transactions */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Today&apos;s Activity</h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {summary.todayTransactions.length} items
          </span>
        </div>

        {summary.todayTransactions.length === 0 ? (
          <div className="py-8 text-center space-y-1">
            <p className="text-sm text-slate-400">No spends logged today</p>
            <p className="text-xs text-slate-500">Tap Log Spend or import a bank statement.</p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {summary.todayTransactions.map((tx) => (
              <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{tx.merchantKey.toUpperCase()}</p>
                  <p className="text-xs text-slate-400 truncate">{tx.category}</p>
                </div>
                <span
                  className={`text-sm font-semibold tabular-nums shrink-0 ${
                    tx.type === 'credit' ? 'text-[#22C55E]' : 'text-white'
                  }`}
                >
                  {tx.type === 'credit' ? '+' : '-'}
                  {formatINR(tx.amountPaise)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
