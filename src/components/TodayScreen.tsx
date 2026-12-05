import React, { useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { formatINR, rupeesToPaise } from '../engine/money';
import { categorizeTransaction, extractMerchantKey } from '../engine/categorize';
import type {
  Category,
  OverspendAnalysis,
  RecoveryChoice,
  RecoveryMode,
  TodaySummary,
  Transaction,
} from '../engine/types';
import { EXPENSE_CATEGORIES } from '../engine/types';

interface Props {
  summary: TodaySummary;
  overspend: OverspendAnalysis;
  activeRecovery: RecoveryChoice | null;
  learnedRules: Record<string, Category>;
  onOpenImport: () => void;
  onAddManualTx: (tx: Transaction) => Promise<void>;
  onAcceptRecovery: (mode: RecoveryMode) => Promise<void>;
  onClearRecovery: () => Promise<void>;
}

export const TodayScreen: React.FC<Props> = ({
  summary,
  overspend,
  activeRecovery,
  learnedRules,
  onOpenImport,
  onAddManualTx,
  onAcceptRecovery,
  onClearRecovery,
}) => {
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [amount, setAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [catOverride, setCatOverride] = useState<Category | 'auto'>('auto');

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
